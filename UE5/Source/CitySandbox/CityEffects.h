#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "CityEffects.generated.h"

class UMaterialInterface;
class UProceduralMeshComponent;
class UStaticMesh;
class UStaticMeshComponent;

UCLASS()
class CITYSANDBOX_API ACityEffects : public AActor
{
    GENERATED_BODY()

public:
    ACityEffects();

    void Impact(FName Kind, FName Group, const FVector& Point, const FVector& Normal,
        const FTransform& Surface, const FLinearColor& Color, float Ratio, bool bBroken,
        int32 FragmentCount, const FVector& Dimensions);
    void RemoveMarks(FName Group);
    void ResetEffects();
    int32 GetMarkCount() const { return Marks.Num(); }
    int32 GetDebrisCount() const { return Debris.Num(); }
    virtual void Tick(float DeltaSeconds) override;

private:
    struct FContactMark
    {
        FName Group;
        FVector Point;
        FVector Normal;
        FTransform Surface;
        TWeakObjectPtr<UProceduralMeshComponent> Mesh;
        int32 Seed = 0;
        float Damage = 0;
    };

    struct FLoosePiece
    {
        TWeakObjectPtr<UStaticMeshComponent> Mesh;
        double Expiry = 0;
        bool bChip = false;
    };

    UPROPERTY()
    TObjectPtr<UStaticMesh> FragmentMesh;

    UPROPERTY()
    TObjectPtr<UMaterialInterface> TintMaterial;

    TArray<FContactMark> Marks;
    TArray<FLoosePiece> Debris;

    void DrawContact(FName Kind, FName Group, const FVector& Point, const FVector& Normal,
        const FTransform& Surface, const FLinearColor& Color, float Ratio);
    void ReleasePiece(int32 Index);
    UMaterialInterface* MakeTint(const FLinearColor& Color);
};
