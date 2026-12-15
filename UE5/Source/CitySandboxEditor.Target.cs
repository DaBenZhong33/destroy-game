using UnrealBuildTool;

public class CitySandboxEditorTarget : TargetRules
{
    public CitySandboxEditorTarget(TargetInfo Target) : base(Target)
    {
        Type = TargetType.Editor;
        DefaultBuildSettings = BuildSettingsVersion.V5;
        IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_6;
        ExtraModuleNames.Add("CitySandbox");
    }
}
