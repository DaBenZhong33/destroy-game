#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "CityCharacter.generated.h"

class ACityBlock;
class UCameraComponent;
class UMaterialInterface;
class UStaticMesh;

UCLASS()
class CITYSANDBOX_API ACityCharacter : public ACharacter
{
    GENERATED_BODY()

public:
    ACityCharacter();
    virtual void Tick(float DeltaSeconds) override;
    virtual void PawnClientRestart() override;

    int32 GetSelectedTool() const { return SelectedTool; }
    int32 GetBrokenCount() const;
    bool GetTarget(FString& Label, float& Remaining) const;

protected:
    virtual void BeginPlay() override;
    virtual void SetupPlayerInputComponent(UInputComponent* Input) override;

private:
    UPROPERTY()
    TObjectPtr<UCameraComponent> View;

    UPROPERTY()
    TObjectPtr<USceneComponent> Rig;

    UPROPERTY()
    TArray<TObjectPtr<USceneComponent>> Tools;

    UPROPERTY()
    TObjectPtr<UStaticMesh> Cube;

    UPROPERTY()
    TObjectPtr<UStaticMesh> Cylinder;

    UPROPERTY()
    TObjectPtr<UMaterialInterface> Surface;

    TWeakObjectPtr<ACityBlock> Block;
    int32 SelectedTool = 0;
    bool bUsingTool = false;
    float Cooldown = 0.f;
    float WalkPhase = 0.f;
    float EquipTime = 0.f;

    void BuildTools();
    void AnimateTool(float DeltaSeconds);
    void SelectTool(int32 Index);
    void SelectHammer() { SelectTool(0); }
    void SelectResonator() { SelectTool(1); }
    void SelectGripper() { SelectTool(2); }
    void NextTool() { SelectTool((SelectedTool + 1) % 3); }
    void PreviousTool() { SelectTool((SelectedTool + 2) % 3); }
    void PressTool();
    void ReleaseTool();
    void ApplyTool();
    void LookHorizontal(float Value);
    void LookVertical(float Value);
    void ResetBlock();
    void ReturnToStreet();
    void TogglePause();
};
