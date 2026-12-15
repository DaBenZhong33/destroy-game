#include "CityEffects.h"

#include "Components/SceneComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "Materials/MaterialInterface.h"
#include "ProceduralMeshComponent.h"
#include "UObject/ConstructorHelpers.h"

namespace CityFX
{
constexpr int32 MaxContacts = 48;
constexpr int32 MaxBodies = 48;
const FName Glass(TEXT("glass"));
const FName Wood(TEXT("wood"));
const FName Cloth(TEXT("cloth"));
const FName Metal(TEXT("metal"));
const FName Brick(TEXT("brick"));

struct FStrokeLayer
{
    TArray<FVector> Vertices;
    TArray<int32> Triangles;

    void AddQuad(const FVector& A, const FVector& B, const FVector& C, const FVector& D)
    {
        const int32 I = Vertices.Num();
        Vertices.Append({A, B, C, D});
        // A broken pane can be approached from either side.
        Triangles.Append({I, I + 1, I + 2, I, I + 2, I + 3,
                          I, I + 2, I + 1, I, I + 3, I + 2});
    }

    void Submit(UProceduralMeshComponent* Mesh, int32 Index, const FVector& N) const
    {
        if (Vertices.IsEmpty())
        {
            Mesh->ClearMeshSection(Index);
            return;
        }
        TArray<FVector> Normals;
        Normals.Init(N, Vertices.Num());
        Mesh->CreateMeshSection_LinearColor(Index, Vertices, Triangles, Normals,
            TArray<FVector2D>(), TArray<FLinearColor>(), TArray<FProcMeshTangent>(), false, false);
    }
};

struct FSurfacePen
{
    FStrokeLayer Layers[2];
    FVector U, V, N;
    FVector2D Min, Max;

    FSurfacePen(const FTransform& Surface, const FVector& Point, const FVector& Normal) : N(Normal)
    {
        const FVector HalfSize = Surface.GetScale3D().GetAbs() * 50.0;
        const FQuat Rotation = Surface.GetRotation();
        const FVector Axes[] = {Rotation.GetAxisX(), Rotation.GetAxisY(), Rotation.GetAxisZ()};
        int32 Face = 0;
        for (int32 I = 1; I < 3; ++I)
        {
            if (FMath::Abs(Axes[I] | N) > FMath::Abs(Axes[Face] | N)) Face = I;
        }
        int32 A = (Face + 1) % 3, B = (Face + 2) % 3;
        if (HalfSize[A] < HalfSize[B]) Swap(A, B);
        U = FVector::VectorPlaneProject(Axes[A], N).GetSafeNormal();
        V = FVector::CrossProduct(N, U).GetSafeNormal();
        const FVector Offset = Surface.GetLocation() - Point;
        const FVector2D Center(Offset | U, Offset | V);
        const FVector2D Bounds(HalfSize[A], HalfSize[B]);
        Min = Center - Bounds;
        Max = Center + Bounds;
    }

    FVector Position(const FVector2D& P, int32 Layer) const
    {
        return U * FMath::Clamp(P.X, Min.X, Max.X) + V * FMath::Clamp(P.Y, Min.Y, Max.Y)
            + N * (Layer == 0 ? 0.16 : 0.21);
    }

    void Stroke(FVector2D A, FVector2D B, double Width, int32 Layer = 0)
    {
        // Clip the center line first, otherwise a long off-face branch would
        // leave a stripe running down the boundary of the whole wall.
        const FVector2D D = B - A;
        double Entry = 0.0, Exit = 1.0;
        for (int32 I = 0; I < 2; ++I)
        {
            if (FMath::IsNearlyZero(D[I]))
            {
                if (A[I] < Min[I] || A[I] > Max[I]) return;
                continue;
            }
            const double T0 = (Min[I] - A[I]) / D[I], T1 = (Max[I] - A[I]) / D[I];
            Entry = FMath::Max(Entry, FMath::Min(T0, T1));
            Exit = FMath::Min(Exit, FMath::Max(T0, T1));
        }
        if (Entry >= Exit || D.IsNearlyZero()) return;
        B = A + D * Exit;
        A += D * Entry;
        const FVector2D Edge = FVector2D(-D.Y, D.X).GetSafeNormal() * (Width * .5);
        Layers[Layer].AddQuad(Position(A - Edge, Layer), Position(A + Edge, Layer),
            Position(B + Edge, Layer), Position(B - Edge, Layer));
    }

    void Crack(const FVector2D& A, const FVector2D& B, double Width)
    {
        const FVector2D Lip(Width * .45, Width * -.53);
        Stroke(A, B, Width);
        Stroke(A + Lip, B + Lip, Width * .45, 1);
    }
};

FVector2D Direction(float Angle)
{
    return FVector2D(FMath::Cos(Angle), FMath::Sin(Angle));
}

void Fracture(FSurfacePen& Pen, FRandomStream& Random, FName Kind, float Damage)
{
    const bool bGlass = Kind == Glass;
    const int32 Rays = bGlass ? 14 : 8;
    const float Reach = 2.4f + Damage * 7.6f;
    const float Start = Random.FRandRange(0.f, 2.f * PI);
    FVector2D Paths[14][11];
    for (int32 I = 0; I < Rays; ++I)
    {
        const float Angle = Start + 2.f * PI * (I + Random.FRandRange(0.f, .78f)) / Rays;
        const FVector2D Along = Direction(Angle), Across(-Along.Y, Along.X);
        const float Step = bGlass ? Random.FRandRange(7.f, 10.f) : Random.FRandRange(3.4f, 7.5f);
        const float Width = (bGlass ? .33f : .58f) * Random.FRandRange(.7f, 1.4f) * (1.f + Damage);
        Paths[I][0] = FVector2D::ZeroVector;
        // Sample the entire path every time, including unrevealed segments.
        // This keeps all earlier bends in place as the damage accumulates.
        for (int32 J = 1; J <= 10; ++J)
        {
            const float Kink = bGlass ? 1.75f : 3.8f;
            const FVector2D P = Along * (Step * J) + Across * Random.FRandRange(-Kink, Kink);
            Paths[I][J] = P;
            const FVector2D Prev = Paths[I][J - 1];
            const float T = FMath::Clamp(Reach - J + 1.f, 0.f, 1.f);
            if (T > 0.f) Pen.Crack(Prev, Prev + (P - Prev) * T, Width * (1.1 - .063 * J));
            if (!bGlass && (J == 2 || J == 5 || J == 8))
            {
                FVector2D Fork = P;
                const float Bend = Random.FRand() < .5f ? -.96f : .96f;
                for (int32 K = 0; K < 4; ++K)
                {
                    const FVector2D End = Fork + Direction(Angle + Bend + Random.FRandRange(-.6f, .6f))
                        * Random.FRandRange(2.f, 5.2f);
                    const float Open = FMath::Clamp((Reach - J) * 2.f - K, 0.f, 1.f);
                    if (Open > 0.f) Pen.Crack(Fork, Fork + (End - Fork) * Open, Width * .44);
                    Fork = End;
                }
            }
        }
    }
    if (bGlass)
    {
        for (int32 I = 0; I < Rays; ++I)
        {
            for (int32 J = 1; J <= 8; ++J)
            {
                const float Gap = Random.FRand();
                if (J > Reach || Gap < J * .073f) continue;
                const FVector2D A = Paths[I][J], B = Paths[(I + 1) % Rays][J];
                const FVector2D Mid = (A + B) * (.43 + .07 * Gap);
                Pen.Crack(A, Mid, .43);
                Pen.Crack(Mid, B, .33);
            }
        }
    }
    const float Radius = (bGlass ? 1.1f : 2.2f) + Damage * (bGlass ? 2.5f : 6.5f);
    for (int32 I = 0; I < 22; ++I)
    {
        const FVector2D Edge = Direction(I * 2.f * PI / 22.f) * Radius * Random.FRandRange(.66f, 1.26f);
        Pen.Stroke(FVector2D::ZeroVector, Edge, Radius * .46);
        Pen.Stroke(Edge * .79, Edge, Radius * .17, 1);
    }
}

void Scuff(FSurfacePen& Pen, FRandomStream& Random, FName Kind, float Damage)
{
    const bool bMetal = Kind == Metal, bCloth = Kind == Cloth;
    const float Angle = bCloth || bMetal ? Random.FRandRange(-PI, PI) : 0.f;
    const FVector2D Along = Direction(Angle), Across(-Along.Y, Along.X);
    const double Length = (bMetal ? 14. : 49.) * (.3 + Damage);
    if (bMetal)
    {
        for (int32 I = 0; I < 13; ++I)
        {
            const FVector2D Center = Across * (Random.FRandRange(-.4f, .4f) * Length);
            Pen.Crack(Center - Along * (Random.FRand() * Length),
                Center + Along * (Random.FRand() * Length) + Across * Random.FRandRange(-2.f, 2.f),
                Random.FRandRange(.24f, 1.08f));
        }
        return;
    }
    FVector2D P = -Along * Length;
    for (int32 I = 1; I <= 20; ++I)
    {
        const double Gap = .35 + FMath::Sin(I * PI / 20.f) * (1.5 + Damage * 4.);
        const FVector2D Next = Along * (Length * (I * .1 - 1.))
            + Across * Random.FRandRange(-1.f, 1.f) * (bCloth ? 2.8 : .8);
        Pen.Crack(P, Next, Gap);
        const double Strand = Random.FRandRange(-1.f, 1.f);
        Pen.Stroke(Next, Next + Along * (bCloth ? 2. : 12.) * Strand
            + Across * (bCloth ? 7. : 2.) * Strand, .25, 1);
        P = Next;
    }
}
}

ACityEffects::ACityEffects()
{
    PrimaryActorTick.bCanEverTick = true;
    PrimaryActorTick.bStartWithTickEnabled = false;
    PrimaryActorTick.TickInterval = .2f;
    SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("EffectsRoot")));
    static ConstructorHelpers::FObjectFinder<UStaticMesh> Cube(TEXT("/Engine/BasicShapes/Cube.Cube"));
    static ConstructorHelpers::FObjectFinder<UMaterialInterface> Basic(
        TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
    FragmentMesh = Cube.Object;
    TintMaterial = Basic.Object;
}

UMaterialInterface* ACityEffects::MakeTint(const FLinearColor& Color)
{
    if (!TintMaterial) return nullptr;
    UMaterialInstanceDynamic* Material = UMaterialInstanceDynamic::Create(TintMaterial.Get(), this);
    Material->SetVectorParameterValue(TEXT("Color"), Color);
    return Material;
}

void ACityEffects::DrawContact(FName Kind, FName Group, const FVector& Point, const FVector& Normal,
    const FTransform& Surface, const FLinearColor& Color, float Ratio)
{
    FContactMark* Mark = Marks.FindByPredicate([&](const FContactMark& M)
    {
        return M.Group == Group && M.Mesh.IsValid() && M.Surface.Equals(Surface, .01)
            && (M.Normal | Normal) > .999 && FVector::DistSquared(M.Point, Point) < 100.;
    });
    if (!Mark)
    {
        if (Marks.Num() >= CityFX::MaxContacts)
        {
            if (Marks[0].Mesh.IsValid()) Marks[0].Mesh->DestroyComponent();
            Marks.RemoveAt(0);
        }
        Mark = &Marks.AddDefaulted_GetRef();
        Mark->Group = Group;
        Mark->Point = Point;
        Mark->Normal = Normal;
        Mark->Surface = Surface;
        Mark->Seed = FMath::Rand();
        UProceduralMeshComponent* Mesh = NewObject<UProceduralMeshComponent>(this);
        Mesh->SetupAttachment(GetRootComponent());
        Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Mesh->SetGenerateOverlapEvents(false);
        Mesh->SetCanEverAffectNavigation(false);
        Mesh->SetCastShadow(false);
        Mesh->RegisterComponent();
        Mesh->SetWorldLocationAndRotation(Point, FQuat::Identity);
        const FLinearColor Dark = Kind == CityFX::Glass ? FLinearColor(.021f, .09f, .14f)
            : FLinearColor(Color.R * .04f, Color.G * .04f, Color.B * .04f);
        FLinearColor Rim = FLinearColor(.72f, .65f, .56f);
        if (Kind == CityFX::Glass || Kind == CityFX::Metal) Rim = FLinearColor(.78f, .94f, 1.f);
        if (Kind == CityFX::Brick || Kind == CityFX::Wood) Rim = FLinearColor(.81f, .42f, .18f);
        Mesh->SetMaterial(0, MakeTint(Dark));
        Mesh->SetMaterial(1, MakeTint(Rim));
        Mark->Mesh = Mesh;
    }
    Mark->Damage = FMath::Max(Ratio, Mark->Damage);
    FRandomStream Random(Mark->Seed);
    CityFX::FSurfacePen Pen(Mark->Surface, Mark->Point, Mark->Normal);
    if (Kind == CityFX::Wood || Kind == CityFX::Cloth || Kind == CityFX::Metal)
        CityFX::Scuff(Pen, Random, Kind, Mark->Damage);
    else
        CityFX::Fracture(Pen, Random, Kind, Mark->Damage);
    Pen.Layers[0].Submit(Mark->Mesh.Get(), 0, Mark->Normal);
    Pen.Layers[1].Submit(Mark->Mesh.Get(), 1, Mark->Normal);
}

void ACityEffects::Impact(FName Kind, FName Group, const FVector& Point, const FVector& Normal,
    const FTransform& Surface, const FLinearColor& Color, float Ratio, bool bBroken,
    int32 FragmentCount, const FVector& Dimensions)
{
    const FVector N = Normal.IsNearlyZero() ? FVector::UpVector : Normal.GetSafeNormal();
    if (bBroken) RemoveMarks(Group);
    else DrawContact(Kind, Group, Point, N, Surface, Color, FMath::Clamp(Ratio, 0.f, 1.f));

    if (!FragmentMesh || !GetWorld() || FragmentCount <= 0) return;
    const int32 Count = bBroken ? FMath::Min(FragmentCount, 16) : FMath::Min(FragmentCount, 3);
    const double Time = GetWorld()->GetTimeSeconds();
    const bool bGlass = Kind == CityFX::Glass;
    const FLinearColor Tint = bGlass ? FLinearColor(.46f, .77f, .84f) : Color;
    UMaterialInterface* Main = MakeTint(Tint);
    UMaterialInterface* Light = MakeTint(FLinearColor::LerpUsingHSV(Tint, FLinearColor::White, .19f));
    FVector U, V;
    N.FindBestAxisVectors(U, V);
    for (int32 I = 0; I < Count; ++I)
    {
        if (Debris.Num() >= CityFX::MaxBodies)
        {
            const int32 FirstChip = Debris.IndexOfByPredicate([](const FLoosePiece& P) { return P.bChip; });
            ReleasePiece(FirstChip != INDEX_NONE ? FirstChip : 0);
        }
        const bool bChip = !bBroken || (Count > 4 && I % 4 == 3);
        const float Scale = bChip ? FMath::FRandRange(.14f, .32f) : FMath::FRandRange(.65f, 1.26f);
        FVector Size = Dimensions.GetAbs() * Scale;
        for (int32 Axis = 0; Axis < 3; ++Axis)
            Size[Axis] = FMath::Clamp(Size[Axis] * FMath::FRandRange(.74f, 1.16f), 1.2, 45.);

        const float Spread = bChip ? 5.f : 19.f;
        const FVector Radial = U * FMath::FRandRange(-1.f, 1.f) + V * FMath::FRandRange(-1.f, 1.f);
        const FVector Location = Point + N * (.6 * Size.Size() + 1.) + Radial * Spread;
        const FRotator Rotation(FMath::FRandRange(-90.f, 90.f), FMath::FRandRange(-180.f, 180.f),
            FMath::FRandRange(-90.f, 90.f));
        UStaticMeshComponent* Piece = NewObject<UStaticMeshComponent>(this);
        Piece->SetMobility(EComponentMobility::Movable);
        Piece->SetStaticMesh(FragmentMesh.Get());
        Piece->SetWorldTransform(FTransform(Rotation, Location, Size / 100.));
        Piece->SetMaterial(0, I % 3 == 1 ? Light : Main);
        Piece->SetCastShadow(!bChip);
        Piece->SetCanEverAffectNavigation(false);
        Piece->SetGenerateOverlapEvents(false);
        Piece->SetCollisionEnabled(ECollisionEnabled::PhysicsOnly);
        Piece->SetCollisionObjectType(ECC_PhysicsBody);
        Piece->SetCollisionResponseToAllChannels(ECR_Ignore);
        Piece->SetCollisionResponseToChannel(ECC_WorldStatic, ECR_Block);
        Piece->SetCollisionResponseToChannel(ECC_WorldDynamic, ECR_Block);
        Piece->RegisterComponent();
        Piece->SetSimulatePhysics(true);
        Piece->SetEnableGravity(true);
        Piece->SetUseCCD(bChip || bGlass);
        Piece->SetLinearDamping(Kind == CityFX::Cloth ? 1.35f : .18f);
        Piece->SetAngularDamping(.65f);
        Piece->SetPhysicsLinearVelocity(N * FMath::FRandRange(48.f, 158.f)
            + Radial * FMath::FRandRange(60.f, 175.f) + FVector::UpVector * FMath::FRandRange(28.f, 142.f));
        Piece->SetPhysicsAngularVelocityInDegrees(FMath::VRand() * FMath::FRandRange(160.f, 690.f));
        FLoosePiece& Record = Debris.AddDefaulted_GetRef();
        Record.Mesh = Piece;
        Record.bChip = bChip;
        Record.Expiry = Time + (bChip ? FMath::FRandRange(2.f, 4.f) : FMath::FRandRange(10.f, 15.f));
    }
    SetActorTickEnabled(true);
}

void ACityEffects::RemoveMarks(FName Group)
{
    for (int32 I = Marks.Num() - 1; I >= 0; --I)
    {
        if (Marks[I].Group != Group) continue;
        if (Marks[I].Mesh.IsValid()) Marks[I].Mesh->DestroyComponent();
        Marks.RemoveAt(I);
    }
}

void ACityEffects::ReleasePiece(int32 Index)
{
    if (Debris[Index].Mesh.IsValid()) Debris[Index].Mesh->DestroyComponent();
    Debris.RemoveAt(Index);
}

void ACityEffects::ResetEffects()
{
    for (const FContactMark& Mark : Marks)
        if (Mark.Mesh.IsValid()) Mark.Mesh->DestroyComponent();
    Marks.Reset();
    while (!Debris.IsEmpty()) ReleasePiece(Debris.Num() - 1);
    SetActorTickEnabled(false);
}

void ACityEffects::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    const double Time = GetWorld()->GetTimeSeconds();
    for (int32 I = Debris.Num() - 1; I >= 0; --I)
        if (Time >= Debris[I].Expiry || !Debris[I].Mesh.IsValid()) ReleasePiece(I);
    if (Debris.IsEmpty()) SetActorTickEnabled(false);
}
