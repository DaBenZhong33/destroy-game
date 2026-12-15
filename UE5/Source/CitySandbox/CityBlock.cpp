#include "CityBlock.h"

#include "CityEffects.h"
#include "Components/BoxComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/SkyAtmosphereComponent.h"
#include "Components/SkyLightComponent.h"
#include "Components/TextRenderComponent.h"
#include "Dom/JsonObject.h"
#include "Engine/Engine.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/Pawn.h"
#include "GameFramework/PlayerController.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "PhysicsEngine/PhysicsHandleComponent.h"
#include "Serialization/JsonSerializer.h"
#include "UObject/ConstructorHelpers.h"

namespace CityData
{
    constexpr float Reach[] = {325.f, 1700.f, 800.f};

    TSharedPtr<FJsonObject> Read(const TCHAR* Filename)
    {
        FString Source;
        TSharedPtr<FJsonObject> Root;
        if (FFileHelper::LoadFileToString(Source, *FPaths::Combine(FPaths::ProjectContentDir(), TEXT("City"), Filename)))
        {
            const auto Reader = TJsonReaderFactory<>::Create(Source);
            if (FJsonSerializer::Deserialize(Reader, Root)) return Root;
        }
        UE_LOG(LogTemp, Error, TEXT("City: cannot read %s"), Filename);
        return nullptr;
    }

    FVector Vector(const TArray<TSharedPtr<FJsonValue>>& Values)
    {
        return FVector(Values[0]->AsNumber(), Values[1]->AsNumber(), Values[2]->AsNumber());
    }
}

ACityBlock::ACityBlock()
{
    SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Street")));
    Grip = CreateDefaultSubobject<UPhysicsHandleComponent>(TEXT("Grip"));
    static ConstructorHelpers::FObjectFinder<UStaticMesh> Box(TEXT("/Engine/BasicShapes/Cube.Cube"));
    static ConstructorHelpers::FObjectFinder<UStaticMesh> Round(TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
    static ConstructorHelpers::FObjectFinder<UMaterialInterface> Paint(TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
    Cube = Box.Object;
    Cylinder = Round.Object;
    BaseMaterial = Paint.Object;

    auto* Sky = CreateDefaultSubobject<USkyAtmosphereComponent>(TEXT("Sky"));
    Sky->SetupAttachment(RootComponent);
    auto* Sun = CreateDefaultSubobject<UDirectionalLightComponent>(TEXT("Sun"));
    Sun->SetupAttachment(RootComponent);
    Sun->SetMobility(EComponentMobility::Movable);
    Sun->SetRelativeRotation(FRotator(-48., -36., 0.));
    Sun->SetAtmosphereSunLight(true);
    Sun->SetLightColor(FLinearColor(1.f, .91f, .78f));
    Sun->SetIntensity(4.2f);
    Sun->SetDynamicShadowDistanceMovableLight(4800.f);
    auto* Fill = CreateDefaultSubobject<USkyLightComponent>(TEXT("Ambient"));
    Fill->SetupAttachment(RootComponent);
    Fill->SetMobility(EComponentMobility::Movable);
    Fill->SetIntensity(1.2f);
}

void ACityBlock::BeginPlay()
{
    Super::BeginPlay();
    if (!Cube || !Cylinder || !BaseMaterial || !LoadCity())
    {
        UE_LOG(LogTemp, Error, TEXT("City: scene or material data missing"));
        if (GEngine) GEngine->AddOnScreenDebugMessage(-1, 60.f, FColor::Red, TEXT("CitySandbox: Content/City data missing"));
        return;
    }
    Effects = GetWorld()->SpawnActor<ACityEffects>();
    for (const FVector& P : {FVector(180,100,308), FVector(720,100,625), FVector(565,-500,310), FVector(565,-500,689)})
    {
        auto* Lamp = NewObject<UPointLightComponent>(this);
        Lamp->SetupAttachment(RootComponent);
        Lamp->SetMobility(EComponentMobility::Movable);
        Lamp->SetRelativeLocation(P);
        Lamp->SetCastShadows(false);
        Lamp->SetAttenuationRadius(800.f);
        Lamp->SetLightColor(FLinearColor(1.f,.84f,.65f));
        Lamp->SetIntensity(3800.f);
        Lamp->RegisterComponent();
    }
    UE_LOG(LogTemp, Display, TEXT("City: ready, %d parts in %d batches"), Parts.Num(), Batches.Num());
}

bool ACityBlock::LoadCity()
{
    const auto Rules = CityData::Read(TEXT("Materials.json"));
    const auto Data = CityData::Read(TEXT("Block.json"));
    if (!Rules.IsValid() || !Data.IsValid() || Data->GetIntegerField(TEXT("version")) != 1) return false;
    for (const auto& Pair : Rules->Values)
    {
        const auto Row = Pair.Value->AsObject();
        FRecipe& R = Recipes.Add(FName(*Pair.Key));
        R.Label = Row->GetStringField(TEXT("label"));
        R.Hardness = FMath::Max(1.f, float(Row->GetNumberField(TEXT("hardness"))));
        R.Fragments = Row->GetIntegerField(TEXT("fragments"));
        R.Dimensions = CityData::Vector(Row->GetArrayField(TEXT("dimensions"))) * 16.;
    }

    TMap<FString, int32> BatchKeys;
    const auto& Rows = Data->GetArrayField(TEXT("parts"));
    Parts.Reserve(Rows.Num());
    for (const auto& Value : Rows)
    {
        const auto Row = Value->AsObject();
        const FName Group(*Row->GetStringField(TEXT("group")));
        const FName Kind(*Row->GetStringField(TEXT("kind")));
        const FString Shape = Row->GetStringField(TEXT("shape"));
        const FVector Pos = CityData::Vector(Row->GetArrayField(TEXT("p")));
        const FVector Size = CityData::Vector(Row->GetArrayField(TEXT("size")));
        const auto& Q = Row->GetArrayField(TEXT("q"));
        const FQuat Rotation(Q[0]->AsNumber(), Q[1]->AsNumber(), Q[2]->AsNumber(), Q[3]->AsNumber());
        const FString Hex = Row->GetStringField(TEXT("color"));
        const FColor Tint = FColor::FromHex(Hex);
        const int32 Id = Parts.AddDefaulted();
        FPart& P = Parts[Id];
        P.Group = Group;
        P.Pose = FTransform(Rotation.GetNormalized(), Pos, Size / 100.);
        P.Color = FLinearColor::FromSRGBColor(Tint);
        FSection& Section = Sections.FindOrAdd(Group);
        Section.Kind = Kind;
        Section.Parts.Add(Id);
        Section.Bounds += FBox(FVector(-50),FVector(50)).TransformBy(P.Pose);
        FString Parent;
        if (Row->TryGetStringField(TEXT("attachedTo"), Parent) && !Parent.IsEmpty())
            Sections.FindOrAdd(FName(*Parent)).Attached.AddUnique(Group);

        if (Shape == TEXT("sign"))
        {
            auto* Sign = NewObject<UTextRenderComponent>(this);
            Sign->SetupAttachment(RootComponent);
            Sign->SetRelativeLocationAndRotation(Pos, Rotation.GetNormalized());
            Sign->SetHorizontalAlignment(EHTA_Center);
            Sign->SetVerticalAlignment(EVRTA_TextCenter);
            Sign->SetTextRenderColor(Tint);
            const FString Text = Row->GetStringField(TEXT("text"));
            Sign->SetWorldSize(FMath::Min(Size.Z * .87, Size.Y * 1.35 / FMath::Max(1, Text.Len())));
            Sign->SetText(FText::FromString(Text));
            Sign->SetCollisionEnabled(ECollisionEnabled::NoCollision);
            Sign->RegisterComponent();
            P.Sign = Sign;
            continue;
        }
        // One draw group per mesh, paint and collision policy. Keep scenery separate
        // so a wall update never rebuilds the background or the street foundation.
        const bool bSolid = Row->GetBoolField(TEXT("solid"));
        const bool bReactive = !Kind.IsNone();
        const FString Key = FString::Printf(TEXT("%s:%s:%d:%d"), *Shape, *Hex, int32(bSolid), int32(bReactive));
        if (!BatchKeys.Contains(Key))
        {
            const int32 Index = Batches.AddDefaulted();
            auto* Mesh = NewObject<UInstancedStaticMeshComponent>(this);
            Mesh->SetupAttachment(RootComponent);
            Mesh->SetMobility(EComponentMobility::Movable);
            Mesh->SetStaticMesh(Shape == TEXT("cylinder") ? Cylinder.Get() : Cube.Get());
            auto* Material = UMaterialInstanceDynamic::Create(BaseMaterial, this);
            Material->SetVectorParameterValue(TEXT("Color"), P.Color);
            Mesh->SetMaterial(0, Material);
            Mesh->SetCanEverAffectNavigation(false);
            Mesh->SetGenerateOverlapEvents(false);
            Mesh->SetCastShadow(bSolid || bReactive);
            Mesh->SetCollisionObjectType(ECC_WorldStatic);
            Mesh->SetCollisionEnabled(bSolid ? ECollisionEnabled::QueryAndPhysics :
                (bReactive ? ECollisionEnabled::QueryOnly : ECollisionEnabled::NoCollision));
            Mesh->SetCollisionResponseToAllChannels(bSolid ? ECR_Block : ECR_Ignore);
            if (bReactive) Mesh->SetCollisionResponseToChannel(ECC_Visibility, ECR_Block);
            Mesh->RegisterComponent();
            BatchKeys.Add(Key, Index);
            Batches[Index].Mesh = Mesh;
            MeshToBatch.Add(Mesh, Index);
        }
        P.Batch = BatchKeys.FindChecked(Key);
        Batches[P.Batch].AllParts.Add(Id);
    }
    for (int32 Index = 0; Index < Batches.Num(); ++Index) Refresh(Index);
    return !Parts.IsEmpty();
}

void ACityBlock::Refresh(int32 BatchIndex)
{
    FBatch& Batch = Batches[BatchIndex];
    auto* Mesh = Batch.Mesh.Get();
    if (!Mesh) return;
    Mesh->ClearInstances();
    Batch.ActiveParts.Reset();
    TArray<FTransform> Transforms;
    for (const int32 Id : Batch.AllParts)
    {
        const FPart& P = Parts[Id];
        if (Sections.FindChecked(P.Group).bBroken) continue;
        Batch.ActiveParts.Add(Id);
        Transforms.Add(P.Pose);
    }
    if (!Transforms.IsEmpty()) Mesh->AddInstances(Transforms, false, false, false);
}

bool ACityBlock::Trace(const FVector& Origin, const FVector& Direction, float Distance, FContact& Contact) const
{
    FHitResult Hit;
    FCollisionQueryParams Query;
    if (const APlayerController* PC = GetWorld()->GetFirstPlayerController())
        if (const APawn* Pawn = PC->GetPawn()) Query.AddIgnoredActor(Pawn);
    if (!GetWorld()->LineTraceSingleByChannel(Hit, Origin, Origin + Direction * Distance, ECC_Visibility, Query)) return false;
    const int32* BatchId = MeshToBatch.Find(Hit.GetComponent());
    if (!BatchId) return false;
    const FBatch& Batch = Batches[*BatchId];
    if (!Batch.ActiveParts.IsValidIndex(Hit.Item)) return false;
    Contact = {Batch.ActiveParts[Hit.Item], Hit.ImpactPoint, Hit.ImpactNormal};
    return Recipes.Contains(Sections.FindChecked(Parts[Contact.Part].Group).Kind);
}

bool ACityBlock::GetTarget(const FVector& Origin, const FVector& Direction, int32 Tool, FString& OutLabel, float& OutRemaining) const
{
    FContact Contact;
    if (Tool < 0 || Tool > 2 || !Trace(Origin, Direction, CityData::Reach[Tool], Contact)) return false;
    const FSection& Section = Sections.FindChecked(Parts[Contact.Part].Group);
    const FRecipe& R = Recipes.FindChecked(Section.Kind);
    OutLabel = R.Label;
    OutRemaining = 1.f - Section.Damage / R.Hardness;
    return true;
}

void ACityBlock::HideSection(FName Group, TSet<int32>& Dirty)
{
    FSection& Section = Sections.FindChecked(Group);
    if (Section.bBroken) return;
    Section.bBroken = true;
    ++BrokenCount;
    if (Effects) Effects->RemoveMarks(Group);
    for (const int32 Id : Section.Parts)
    {
        const FPart& P = Parts[Id];
        if (P.Sign.IsValid()) P.Sign->SetVisibility(false);
        if (P.Batch != INDEX_NONE) Dirty.Add(P.Batch);
    }
    for (FName Attached : Section.Attached) HideSection(Attached, Dirty);
}

void ACityBlock::UseTool(int32 Tool, const FVector& Origin, const FVector& Direction)
{
    if (Tool < 0 || Tool > 2) return;
    FContact Center;
    if (!Trace(Origin, Direction, CityData::Reach[Tool], Center)) return;
    TSet<int32> Dirty;
    const FName MainGroup = Parts[Center.Part].Group;
    if (Tool == 2)
    {
        const FSection& S = Sections.FindChecked(MainGroup);
        if (S.Bounds.GetSize().Size() > 180.) return;
        HideSection(MainGroup, Dirty);
        for (int32 Id : Dirty) Refresh(Id);
        TakeSection(S);
        return;
    }
    TMap<FName, FContact> Hits;
    Hits.Add(MainGroup, Center);
    if (Tool == 1)
    {
        const FVector Right = Direction.Rotation().RotateVector(FVector::RightVector);
        for (FVector Offset : {Right * 82., Right * -82., FVector(0,0,78), FVector(0,0,-85)})
        {
            FContact Other;
            const FVector Ray = (Center.Point + Offset - Origin).GetSafeNormal();
            if (Trace(Origin, Ray, CityData::Reach[Tool], Other) && FVector::Dist(Center.Point, Other.Point) < 140.)
            {
                const FName Group = Parts[Other.Part].Group;
                if (!Hits.Contains(Group)) Hits.Add(Group, Other);
            }
        }
    }
    // Finish every trace before changing instance indices or exposing the room behind a wall.
    for (const auto& Pair : Hits)
    {
        const FContact& C = Pair.Value;
        const FPart& P = Parts[C.Part];
        FSection& S = Sections.FindChecked(P.Group);
        if (S.bBroken) continue;
        const FRecipe& R = Recipes.FindChecked(S.Kind);
        S.Damage += Tool == 0 ? 1.f : (P.Group == MainGroup ? 1.95f : 1.7f);
        const bool bBroken = S.Damage >= R.Hardness;
        if (Effects) Effects->Impact(S.Kind, P.Group, C.Point, C.Normal, P.Pose, P.Color,
            FMath::Min(1.f, S.Damage / R.Hardness), bBroken, R.Fragments, R.Dimensions);
        if (bBroken) HideSection(P.Group, Dirty);
    }
    for (int32 Id : Dirty) Refresh(Id);
}

void ACityBlock::TakeSection(const FSection& Section)
{
    ReleaseGrab();
    const FVector Pivot = Section.Bounds.GetCenter();
    AActor* Object = GetWorld()->SpawnActor<AActor>();
    if (!Object) return;
    auto* Body = NewObject<UBoxComponent>(Object);
    Object->SetRootComponent(Body);
    Body->SetBoxExtent(Section.Bounds.GetExtent().ComponentMax(FVector(2.)));
    Body->SetCollisionProfileName(TEXT("PhysicsActor"));
    Body->SetCollisionResponseToChannel(ECC_Pawn, ECR_Ignore);
    Body->SetWorldLocation(Pivot);
    Body->RegisterComponent();
    for (int32 Id : Section.Parts)
    {
        const FPart& P = Parts[Id];
        if (P.Batch == INDEX_NONE) continue;
        auto* Source = Batches[P.Batch].Mesh.Get();
        auto* Mesh = NewObject<UStaticMeshComponent>(Object);
        Mesh->SetupAttachment(Body);
        Mesh->SetStaticMesh(Source->GetStaticMesh());
        Mesh->SetMaterial(0, Source->GetMaterial(0));
        Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Mesh->SetRelativeTransform(FTransform(P.Pose.GetRotation(), P.Pose.GetLocation() - Pivot, P.Pose.GetScale3D()));
        Mesh->RegisterComponent();
    }
    Body->SetSimulatePhysics(true);
    Body->SetMassOverrideInKg(NAME_None, 4.f);
    LooseObjects.Add(Object);
    Grip->GrabComponentAtLocationWithRotation(Body, NAME_None, Pivot, FRotator::ZeroRotator);
}

void ACityBlock::UpdateGrab(const FVector& Origin, const FVector& Direction)
{
    if (Grip->GetGrabbedComponent()) Grip->SetTargetLocation(Origin + Direction * 210.);
}

void ACityBlock::ReleaseGrab()
{
    Grip->ReleaseComponent();
}

void ACityBlock::ResetBlock()
{
    ReleaseGrab();
    if (Effects) Effects->ResetEffects();
    for (const auto& Object : LooseObjects) if (Object.IsValid()) Object->Destroy();
    LooseObjects.Reset();
    TSet<int32> Dirty;
    for (auto& Pair : Sections)
    {
        FSection& S = Pair.Value;
        S.Damage = 0;
        if (!S.bBroken) continue;
        S.bBroken = false;
        for (int32 Id : S.Parts)
        {
            const FPart& P = Parts[Id];
            if (P.Sign.IsValid()) P.Sign->SetVisibility(true);
            if (P.Batch != INDEX_NONE) Dirty.Add(P.Batch);
        }
    }
    BrokenCount = 0;
    for (int32 Id : Dirty) Refresh(Id);
}
