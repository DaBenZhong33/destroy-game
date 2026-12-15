using UnrealBuildTool;

public class CitySandbox : ModuleRules
{
    public CitySandbox(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine", "InputCore" });
        PrivateDependencyModuleNames.AddRange(new[] { "Json", "PhysicsCore", "ProceduralMeshComponent" });
    }
}
