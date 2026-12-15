#include "CityCharacter.h"

#include "CityBlock.h"
#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/InputComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "EngineUtils.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "InputCoreTypes.h"
#include "Kismet/GameplayStatics.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "UObject/ConstructorHelpers.h"

namespace CityPlayer
{
    const FVector Start(-1300., 800., 83.);
    const FRotator Facing(9.45, -28.075, 0.);
    constexpr float Intervals[] = {.38f, .18f, .24f};
}

ACityCharacter::ACityCharacter()
{
    PrimaryActorTick.bCanEverTick = true;
    GetCapsuleComponent()->InitCapsuleSize(25.5f, 90.f);
    BaseEyeHeight = 74.f;
    bUseControllerRotationYaw = true;
    UCharacterMovementComponent* Move = GetCharacterMovement();
    Move->MaxStepHeight = 27.f;
    Move->MaxWalkSpeed = 410.f;
    Move->JumpZVelocity = 445.f;
    Move->AirControl = .32f;
    Move->BrakingDecelerationWalking = 2300.f;

    View = CreateDefaultSubobject<UCameraComponent>(TEXT("CityView"));
    View->SetupAttachment(GetCapsuleComponent());
    View->SetRelativeLocation(FVector(0, 0, BaseEyeHeight));
    View->bUsePawnControlRotation = true;
    View->FieldOfView = 94.f;
    View->bEnableFirstPersonScale = true;
    View->FirstPersonScale = .28f;

    Rig = CreateDefaultSubobject<USceneComponent>(TEXT("Hand"));
    Rig->SetupAttachment(View);
    for (const FName Name : {FName(TEXT("Hammer")), FName(TEXT("Resonator")), FName(TEXT("Gripper"))})
    {
        USceneComponent* Mount = CreateDefaultSubobject<USceneComponent>(Name);
        Mount->SetupAttachment(Rig);
        Tools.Add(Mount);
    }
    static ConstructorHelpers::FObjectFinder<UStaticMesh> CubeAsset(TEXT("/Engine/BasicShapes/Cube.Cube"));
    static ConstructorHelpers::FObjectFinder<UStaticMesh> CylinderAsset(TEXT("/Engine/BasicShapes/Cylinder.Cylinder"));
    static ConstructorHelpers::FObjectFinder<UMaterialInterface> MaterialAsset(
        TEXT("/Engine/BasicShapes/BasicShapeMaterial.BasicShapeMaterial"));
    Cube = CubeAsset.Object;
    Cylinder = CylinderAsset.Object;
    Surface = MaterialAsset.Object;
}

void ACityCharacter::BeginPlay()
{
    Super::BeginPlay();
    BuildTools();
    AnimateTool(0.f);
}

void ACityCharacter::PawnClientRestart()
{
    Super::PawnClientRestart();
    if (APlayerController* PC = Cast<APlayerController>(GetController()))
    {
        PC->SetInputMode(FInputModeGameOnly().SetConsumeCaptureMouseDown(false));
        PC->bShowMouseCursor = false;
        PC->SetControlRotation(CityPlayer::Facing);
    }
}

void ACityCharacter::SetupPlayerInputComponent(UInputComponent* Input)
{
    Super::SetupPlayerInputComponent(Input);
    Input->BindAxisKey(EKeys::MouseX, this, &ACityCharacter::LookHorizontal);
    Input->BindAxisKey(EKeys::MouseY, this, &ACityCharacter::LookVertical);
    Input->BindKey(EKeys::SpaceBar, IE_Pressed, this, &ACharacter::Jump);
    Input->BindKey(EKeys::SpaceBar, IE_Released, this, &ACharacter::StopJumping);
    Input->BindKey(EKeys::One, IE_Pressed, this, &ACityCharacter::SelectHammer);
    Input->BindKey(EKeys::Two, IE_Pressed, this, &ACityCharacter::SelectResonator);
    Input->BindKey(EKeys::Three, IE_Pressed, this, &ACityCharacter::SelectGripper);
    Input->BindKey(EKeys::MouseScrollDown, IE_Pressed, this, &ACityCharacter::NextTool);
    Input->BindKey(EKeys::MouseScrollUp, IE_Pressed, this, &ACityCharacter::PreviousTool);
    Input->BindKey(EKeys::LeftMouseButton, IE_Pressed, this, &ACityCharacter::PressTool);
    Input->BindKey(EKeys::LeftMouseButton, IE_Released, this, &ACityCharacter::ReleaseTool);
    Input->BindKey(EKeys::R, IE_Pressed, this, &ACityCharacter::ResetBlock);
    Input->BindKey(EKeys::Home, IE_Pressed, this, &ACityCharacter::ReturnToStreet);
    Input->BindKey(EKeys::P, IE_Pressed, this, &ACityCharacter::TogglePause).bExecuteWhenPaused = true;
}

void ACityCharacter::LookHorizontal(float Value) { AddControllerYawInput(Value); }
void ACityCharacter::LookVertical(float Value) { AddControllerPitchInput(-Value); }

void ACityCharacter::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    APlayerController* PC = Cast<APlayerController>(GetController());
    if (!PC || !PC->IsLocalController()) return;

    if (!Block.IsValid())
    {
        TActorIterator<ACityBlock> It(GetWorld());
        if (It) Block = *It;
    }
    if (GetActorLocation().Z < -450.) ReturnToStreet();
    const bool bSprint = PC->IsInputKeyDown(EKeys::LeftShift) || PC->IsInputKeyDown(EKeys::RightShift);
    GetCharacterMovement()->MaxWalkSpeed = bSprint ? 690.f : 410.f;
    AddMovementInput(GetActorForwardVector(), PC->IsInputKeyDown(EKeys::W) - PC->IsInputKeyDown(EKeys::S));
    AddMovementInput(GetActorRightVector(), PC->IsInputKeyDown(EKeys::D) - PC->IsInputKeyDown(EKeys::A));

    Cooldown = FMath::Max(0.f, Cooldown - DeltaSeconds);
    if (bUsingTool && !PC->IsInputKeyDown(EKeys::LeftMouseButton)) ReleaseTool();
    if (bUsingTool && Block.IsValid())
    {
        if (SelectedTool == 2)
            Block->UpdateGrab(View->GetComponentLocation(), GetControlRotation().Vector());
        else if (Cooldown <= 0.f)
            ApplyTool();
    }
    AnimateTool(DeltaSeconds);
}

void ACityCharacter::SelectTool(int32 Index)
{
    if (SelectedTool == Index) return;
    ReleaseTool();
    SelectedTool = Index;
    Cooldown = 0.f;
    EquipTime = .16f;
    for (int32 I = 0; I < Tools.Num(); ++I) Tools[I]->SetVisibility(I == Index, true);
}

void ACityCharacter::PressTool()
{
    bUsingTool = true;
    if (Cooldown <= 0.f || SelectedTool == 2) ApplyTool();
}

void ACityCharacter::ApplyTool()
{
    if (!Block.IsValid()) return;
    Block->UseTool(SelectedTool, View->GetComponentLocation(), GetControlRotation().Vector());
    Cooldown = CityPlayer::Intervals[SelectedTool];
}

void ACityCharacter::ReleaseTool()
{
    if (SelectedTool == 2 && Block.IsValid()) Block->ReleaseGrab();
    bUsingTool = false;
}

void ACityCharacter::ReturnToStreet()
{
    ReleaseTool();
    StopJumping();
    Cooldown = 0.f;
    GetCharacterMovement()->StopMovementImmediately();
    SetActorLocationAndRotation(CityPlayer::Start, FRotator(0., CityPlayer::Facing.Yaw, 0.),
                                false, nullptr, ETeleportType::TeleportPhysics);
    if (GetController()) GetController()->SetControlRotation(CityPlayer::Facing);
}

void ACityCharacter::ResetBlock()
{
    ReturnToStreet();
    if (Block.IsValid()) Block->ResetBlock();
}

void ACityCharacter::TogglePause()
{
    ReleaseTool();
    StopJumping();
    UGameplayStatics::SetGamePaused(this, !UGameplayStatics::IsGamePaused(this));
}

int32 ACityCharacter::GetBrokenCount() const
{
    return Block.IsValid() ? Block->GetBrokenCount() : 0;
}

bool ACityCharacter::GetTarget(FString& Label, float& Remaining) const
{
    return Block.IsValid() && Block->GetTarget(View->GetComponentLocation(),
        GetControlRotation().Vector(), SelectedTool, Label, Remaining);
}

void ACityCharacter::AnimateTool(float DeltaSeconds)
{
    const float Speed = GetCharacterMovement()->IsMovingOnGround() ? float(GetVelocity().Size2D()) : 0.f;
    WalkPhase = FMath::Fmod(WalkPhase + Speed * DeltaSeconds * .024f, 2.f * PI);
    const float Walk = FMath::Min(1.f, Speed / 410.f);
    EquipTime = FMath::Max(0.f, EquipTime - DeltaSeconds);
    const float Stroke = FMath::Sin(PI * .75f * Cooldown / CityPlayer::Intervals[SelectedTool]);
    const float Strike = SelectedTool == 0 ? Stroke : 0.f;
    const FVector Offset(52.f + Stroke * 3.f, 30.5f + .65f * Walk * FMath::Sin(WalkPhase)
        - 28.f * Strike - 2.f * Stroke, -6.f - SelectedTool * 1.4f - 128.f * EquipTime
        + .55f * Walk * FMath::Cos(2.f * WalkPhase) + 4.7f * Strike);
    Rig->SetRelativeLocationAndRotation(Offset, FRotator(10.f + 13.f * Stroke, 15.f - Strike * 12.f, -16.f - 24.f * Strike));
}

void ACityCharacter::BuildTools()
{
    if (!Cube || !Cylinder || !Surface) return;
    const FColor Black(27, 31, 36), Gunmetal(59, 70, 82), Silver(164, 181, 193), Gold(255, 180, 16);
    const FColor Blue(21, 118, 159), Cyan(60, 240, 255), Orange(254, 89, 33);
    TMap<FColor, UMaterialInstanceDynamic*> Paints;
    auto Part = [this, &Paints](USceneComponent* Parent, FVector At, FVector Size, FColor Paint,
                                 float Roll = 0.f, bool bRound = false)
    {
        UMaterialInstanceDynamic*& Material = Paints.FindOrAdd(Paint);
        if (!Material)
        {
            Material = UMaterialInstanceDynamic::Create(Surface, this);
            Material->SetVectorParameterValue(TEXT("Color"), FLinearColor::FromSRGBColor(Paint));
        }
        UStaticMeshComponent* Piece = NewObject<UStaticMeshComponent>(this);
        Piece->SetupAttachment(Parent);
        Piece->SetStaticMesh(bRound ? Cylinder.Get() : Cube.Get());
        Piece->SetMaterial(0, Material);
        Piece->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Piece->SetGenerateOverlapEvents(false);
        Piece->SetCanEverAffectNavigation(false);
        Piece->SetCastShadow(false);
        Piece->SetOnlyOwnerSee(true);
        Piece->SetFirstPersonPrimitiveType(EFirstPersonPrimitiveType::FirstPerson);
        Piece->SetRelativeTransform(FTransform(FRotator(0, 0, Roll), At, Size / 100.));
        Piece->RegisterComponent();
    };

    Part(Rig, {0, 0, -21}, {3.6, 3.9, 14}, Black);
    Part(Rig, {0, 0, -15}, {4.1, 4.2, .7}, Silver);
    Part(Rig, {0, 3, -23}, {6.5, 6, 9}, Black, -12);
    Part(Rig, {0, 5, -33}, {7.7, 7.7, 15}, Gunmetal, -16);
    Part(Rig, {0, 3.4, -27}, {8, 8, 1}, Gold, -16);
    for (int32 Finger = 0; Finger < 4; ++Finger)
        Part(Rig, {-2.1, 0, -18.8 - 1.65 * Finger}, {2.5, 5.7, 1.46}, Gunmetal, -6);
    Part(Rig, {-3.1, 2.25, -19.2}, {2.5, 2.5, 5.2}, Black, -37);

    USceneComponent* Hammer = Tools[0];
    Part(Hammer, {0, 0, -9}, {2.9, 3.1, 13}, Gold);
    for (int32 I = 0; I < 3; ++I)
        Part(Hammer, {-1.47, 0, -10.4 - 1.45 * I}, {.12, 2.7, .69}, Black, 23);
    Part(Hammer, {0, 0, -6}, {4, 4.4, 5.5}, Black);
    for (int32 I = 0; I < 4; ++I)
        Part(Hammer, {0, 0, -5.1 - I}, {4.45, 4.8, .4}, Gunmetal);
    Part(Hammer, {0, 0, 0}, {6.5, 19, 7}, Gunmetal);
    Part(Hammer, {0, 0, 0}, {7.6, 7.5, 7.8}, Black);
    Part(Hammer, {-3.86, 0, 0}, {.13, 4.2, 1.5}, Gold);
    for (const int32 Sign : {-1, 1})
    {
        Part(Hammer, {0, Sign * 6., 0}, {7.3, 1.52, 7.7}, Gold);
        Part(Hammer, {0, Sign * 8., 0}, {7.8, 2.6, 8.1}, Black);
        Part(Hammer, {0, Sign * 9.8, 0}, {7.25, 1, 7.62}, Silver);
        for (const int32 Side : {-1, 1})
            Part(Hammer, {-3.9, Sign * 2.85, Side * 2.73}, {.33, .68, .68}, Silver);
    }

    USceneComponent* Resonator = Tools[1];
    Part(Resonator, {0, 0, -9}, {2.8, 3.2, 13}, Blue);
    Part(Resonator, {0, 0, -1}, {7.5, 7.5, 14}, Gunmetal, 0, true);
    for (int32 I = 0; I < 6; ++I)
        Part(Resonator, {0, 0, -4.7 + 1.67 * I}, {9.4, 9.4, .93}, Cyan, 0, true);
    for (const int32 Sign : {-1, 1})
    {
        Part(Resonator, {0, 0, Sign * 6.}, {10, 10, 1.7}, Blue, 0, true);
        Part(Resonator, {0, Sign * 4.9, 0}, {3.3, 1.7, 13.5}, Black);
        Part(Resonator, {-1.7, Sign * 4.9, 0}, {.25, .57, 8}, Silver);
    }
    Part(Resonator, {0, 0, 7}, {7, 7, .77}, Black, 0, true);
    Part(Resonator, {0, 0, 7.67}, {5, 5, .65}, Cyan, 0, true);

    USceneComponent* Gripper = Tools[2];
    Part(Gripper, {0, 0, -9}, {3.4, 3.6, 13}, Orange);
    Part(Gripper, {0, 0, -5}, {6, 10, 5.5}, Gunmetal);
    Part(Gripper, {0, 0, -4.1}, {6.5, 12, 2.9}, Orange);
    Part(Gripper, {0, 0, -1.3}, {5.2, 5.2, 2}, Gold, 0, true);
    for (const int32 Sign : {-1, 1})
    {
        Part(Gripper, {0, 6.3 * Sign, .1}, {4.5, 2.7, 9.4}, Orange, Sign * 26.f);
        Part(Gripper, {0, 7.5 * Sign, 6}, {3.7, 2.65, 6.4}, Black, -Sign * 20.f);
        Part(Gripper, {0, 5.63 * Sign, 9.2}, {3.8, 3.65, 1.67}, Orange, -Sign * 20.f);
        Part(Gripper, {-2.37, 8.1 * Sign, 3.92}, {.57, 1.7, 1.7}, Silver);
    }
    for (int32 I = 0; I < Tools.Num(); ++I) Tools[I]->SetVisibility(I == SelectedTool, true);
}
