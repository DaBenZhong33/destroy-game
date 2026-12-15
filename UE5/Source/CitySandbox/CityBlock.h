#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "CityBlock.generated.h"

class ACityEffects;
class UBoxComponent;
class UInstancedStaticMeshComponent;
class UMaterialInterface;
class UPhysicsHandleComponent;
class UStaticMesh;
class UTextRenderComponent;

UCLASS()
class CITYSANDBOX_API ACityBlock : public AActor
{
    GENERATED_BODY()
public:
    ACityBlock();
    virtual void BeginPlay() override;
    void UseTool(int32 Tool, const FVector& Origin, const FVector& Direction);
    void UpdateGrab(const FVector& Origin, const FVector& Direction);
    void ReleaseGrab();
    void ResetBlock();
    int32 GetBrokenCount() const { return BrokenCount; }
    bool GetTarget(const FVector& Origin, const FVector& Direction, int32 Tool,
        FString& OutLabel, float& OutRemaining) const;

private:
    struct FRecipe
    {
        FString Label;
        float Hardness = 1;
        int32 Fragments = 1;
        FVector Dimensions = FVector(12.);
    };
    struct FSection
    {
        FName Kind;
        TArray<int32> Parts;
        TArray<FName> Attached;
        FBox Bounds = FBox(ForceInit);
        float Damage = 0.f;
        bool bBroken = false;
    };
    struct FPart
    {
        FName Group;
        FTransform Pose;
        FLinearColor Color;
        int32 Batch = INDEX_NONE;
        TWeakObjectPtr<UTextRenderComponent> Sign;
    };
    struct FBatch
    {
        TWeakObjectPtr<UInstancedStaticMeshComponent> Mesh;
        TArray<int32> AllParts;
        TArray<int32> ActiveParts;
    };
    struct FContact
    {
        int32 Part = INDEX_NONE;
        FVector Point;
        FVector Normal;
    };

    UPROPERTY() TObjectPtr<UStaticMesh> Cube;
    UPROPERTY() TObjectPtr<UStaticMesh> Cylinder;
    UPROPERTY() TObjectPtr<UMaterialInterface> BaseMaterial;
    UPROPERTY() TObjectPtr<ACityEffects> Effects;
    UPROPERTY() TObjectPtr<UPhysicsHandleComponent> Grip;
    TMap<FName, FRecipe> Recipes;
    TMap<FName, FSection> Sections;
    TArray<FPart> Parts;
    TArray<FBatch> Batches;
    TMap<const UPrimitiveComponent*, int32> MeshToBatch;
    TArray<TWeakObjectPtr<AActor>> LooseObjects;
    int32 BrokenCount = 0;

    bool LoadCity();
    void Refresh(int32 BatchIndex);
    bool Trace(const FVector& Origin, const FVector& Direction, float Distance, FContact& Contact) const;
    void HideSection(FName Group, TSet<int32>& Dirty);
    void TakeSection(const FSection& Section);
};
