#include "CityGameMode.h"

#include "CityBlock.h"
#include "CityCharacter.h"
#include "CityEffects.h"
#include "CityHUD.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "GameFramework/PlayerStart.h"
#include "Misc/CommandLine.h"
#include "Misc/Parse.h"
#include "TimerManager.h"

ACityGameMode::ACityGameMode()
{
    DefaultPawnClass = ACityCharacter::StaticClass();
    HUDClass = ACityHUD::StaticClass();
}

void ACityGameMode::InitGame(const FString& MapName, const FString& Options, FString& ErrorMessage)
{
    Super::InitGame(MapName, Options, ErrorMessage);
    GetWorld()->SpawnActor<APlayerStart>(FVector(-1300, 800, 83), FRotator(0, -28.075, 0));
    GetWorld()->SpawnActor<ACityBlock>();
}

void ACityGameMode::StartPlay()
{
    Super::StartPlay();
#if !UE_BUILD_SHIPPING
    if (IsRunningGame() && FParse::Param(FCommandLine::Get(), TEXT("CitySmokeTest")))
    {
        GetWorldTimerManager().SetTimerForNextTick(this, &ACityGameMode::CheckStreet);
    }
#endif
}

void ACityGameMode::CheckStreet()
{
    TActorIterator<ACityBlock> City(GetWorld());
    TActorIterator<ACityEffects> FX(GetWorld());
    TActorIterator<ACityCharacter> Player(GetWorld());
    bool bOK = City && FX && Player;
    if (bOK)
    {
        const FVector Window(-200,382,165);
        FString Label;
        float Health = 0;
        City->UseTool(0, Window, FVector::ForwardVector);
        bOK &= City->GetTarget(Window, FVector::ForwardVector, 0, Label, Health);
        bOK &= FMath::IsNearlyEqual(Health, .5f) && FX->GetMarkCount() == 1 && City->GetBrokenCount() == 0;
        City->UseTool(0, Window, FVector::ForwardVector);
        bOK &= City->GetBrokenCount() == 1 && FX->GetMarkCount() == 0 && FX->GetDebrisCount() > 0;
        City->ResetBlock();

        const FVector Hall(346,100,165);
        const FVector Across(0.,-1.,0.);
        auto WallBlocksPawn = [this, Hall, Across]()
        {
            return GetWorld()->LineTraceTestByChannel(Hall, Hall + Across * 200., ECC_Pawn);
        };
        bOK &= WallBlocksPawn();
        for (int32 I = 0; I < 5; ++I)
        {
            City->UseTool(0, Hall, Across);
            City->UseTool(0, Hall - FVector(0,0,110), Across);
        }
        bOK &= !WallBlocksPawn() && City->GetBrokenCount() == 2;
        City->ResetBlock();
        bOK &= WallBlocksPawn() && !City->GetBrokenCount() && !FX->GetMarkCount() && !FX->GetDebrisCount();
    }
    UE_LOG(LogTemp, Display, TEXT("CitySmoke: %s"), bOK ? TEXT("PASS") : TEXT("FAIL"));
    FPlatformMisc::RequestExitWithStatus(false, bOK ? 0 : 1);
}
