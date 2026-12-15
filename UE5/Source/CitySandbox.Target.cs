using UnrealBuildTool;

public class CitySandboxTarget : TargetRules
{
    public CitySandboxTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Game;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_6;
        ExtraModuleNames.Add("CitySandbox");
    }
}
