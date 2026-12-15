#pragma once

#include "CoreMinimal.h"
#include "GameFramework/HUD.h"
#include "CityHUD.generated.h"

UCLASS()
class CITYSANDBOX_API ACityHUD : public AHUD
{
    GENERATED_BODY()

public:
    virtual void DrawHUD() override;
};
