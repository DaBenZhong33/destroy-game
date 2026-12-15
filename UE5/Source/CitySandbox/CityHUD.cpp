#include "CityHUD.h"

#include "CityCharacter.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/Font.h"
#include "Kismet/GameplayStatics.h"

void ACityHUD::DrawHUD()
{
    Super::DrawHUD();
    const ACityCharacter* Player = Cast<ACityCharacter>(GetOwningPawn());
    if (!Canvas || !GEngine || !Player) return;

    const float W = Canvas->SizeX, H = Canvas->SizeY;
    const float X = W * .5f, Y = H * .5f;
    const float S = FMath::Clamp(H / 800.f, .75f, 2.5f);
    const FLinearColor Ink(.009f, .014f, .021f, .85f);
    const FLinearColor Light(.96f, .97f, 1.f);
    const FLinearColor Gold(1.f, .59f, .024f);
    const FLinearColor ToolColors[] = {Gold, {.09f, .85f, 1.f}, {1.f, .26f, .086f}};
    UFont* Font = GEngine->GetMediumFont();
    auto Caption = [this, Font, S](const FString& Text, float CenterX, float CenterY,
                                   float MaxWidth, float Height, FLinearColor Color)
    {
        float Tw = 0.f, Th = 0.f;
        GetTextSize(Text, Tw, Th, Font, 1.f);
        if (Th <= 0.f || Tw <= 0.f) return;
        const float Scale = S * FMath::Min(MaxWidth / Tw, Height / Th);
        DrawText(Text, Color, CenterX - Tw * Scale * .5f, CenterY - Th * Scale * .5f, Font, Scale, false);
    };
    const FVector Pos = Player->GetActorLocation();
    const bool bInside = Pos.X > 0. && Pos.X < 1200. && Pos.Y > -1000. && Pos.Y < 600.;
    const FString Location = !bInside ? TEXT("曼哈顿 · 下东区") :
        Pos.Z > 390. ? TEXT("下东区 · 二楼") : Pos.Y < -50. ? TEXT("下东区 · 底商") : TEXT("下东区 · 门厅");
    DrawRect(Ink, 23 * S, 23 * S, 189 * S, 44 * S);
    DrawRect(Gold, 23 * S, 23 * S, 4 * S, 44 * S);
    Caption(Location, 117 * S, 45 * S, 161, 20, Light);
    DrawRect(Ink, W - 176 * S, 23 * S, 153 * S, 44 * S);
    Caption(TEXT("已破坏"), W - 135 * S, 45 * S, 58, 17, Light);
    Caption(FString::FromInt(Player->GetBrokenCount()), W - 66 * S, 45 * S, 64, 22, Gold);

    const TCHAR* Names[] = {TEXT("拆解锤"), TEXT("共振器"), TEXT("引力夹爪")};
    const int32 Tool = Player->GetSelectedTool();
    for (int32 I = 0; I < 3; ++I)
    {
        const float Cx = X + (I - 1) * 126.f * S;
        const bool bActive = I == Tool;
        DrawRect(bActive ? ToolColors[I] : Ink, Cx - 60 * S, H - 76 * S, 120 * S, 48 * S);
        Caption(Names[I], Cx, H - 52 * S, 100, 19, bActive ? FLinearColor::Black : Light);
        if (!bActive) DrawRect(ToolColors[I], Cx - 60 * S, H - 31 * S, 120 * S, 3 * S);
    }

    if (UGameplayStatics::IsGamePaused(this))
    {
        DrawRect({.007f, .012f, .017f, .63f}, 0, 0, W, H);
        Caption(TEXT("已暂停"), X, Y, 245, 43, Light);
        return;
    }

    FString Label;
    float Remaining = 1.f;
    const bool bTarget = Player->GetTarget(Label, Remaining);
    const FLinearColor Accent = bTarget ? ToolColors[Tool] : Light;
    for (const float Side : {-1.f, 1.f})
    {
        DrawLine(X + 4 * S * Side, Y, X + 11 * S * Side, Y, Ink, 4 * S);
        DrawLine(X, Y + 4 * S * Side, X, Y + 11 * S * Side, Ink, 4 * S);
        DrawLine(X + 4 * S * Side, Y, X + 11 * S * Side, Y, Accent, 2 * S);
        DrawLine(X, Y + 4 * S * Side, X, Y + 11 * S * Side, Accent, 2 * S);
    }
    if (bTarget)
    {
        Remaining = FMath::Clamp(Remaining, 0.f, 1.f);
        DrawRect(Ink, X - 88 * S, Y + 24 * S, 176 * S, 42 * S);
        Caption(Label, X - 25 * S, Y + 43 * S, 107, 16, Light);
        Caption(FString::Printf(TEXT("%d%%"), FMath::CeilToInt(Remaining * 100.f)),
                X + 57 * S, Y + 43 * S, 46, 16, Accent);
        DrawRect(Accent, X - 88 * S, Y + 63 * S, 176 * S * Remaining, 3 * S);
    }
}
