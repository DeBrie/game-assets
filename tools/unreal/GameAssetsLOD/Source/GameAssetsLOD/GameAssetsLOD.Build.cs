using UnrealBuildTool;

public class GameAssetsLOD : ModuleRules
{
    public GameAssetsLOD(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new[] { "Core", "CoreUObject", "Engine" });
        if (Target.bBuildEditor)
            PrivateDependencyModuleNames.AddRange(new[] { "InterchangeCore", "InterchangeEngine" });
    }
}
