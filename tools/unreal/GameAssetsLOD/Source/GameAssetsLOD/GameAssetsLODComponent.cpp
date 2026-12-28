#include "GameAssetsLODComponent.h"
#include "GameAssetsLevel.h"
#include "Camera/PlayerCameraManager.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/SkeletalMesh.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "Modules/ModuleManager.h"
#include "SceneManagement.h"
#if WITH_EDITOR
#include "InterchangeManager.h"
#include "InterchangeMeshUtilities.h"
#endif

IMPLEMENT_MODULE(FDefaultModuleImpl, GameAssetsLOD)

UGameAssetsLODComponent::UGameAssetsLODComponent()
{
    PrimaryComponentTick.bCanEverTick = true;
    PrimaryComponentTick.TickGroup = TG_PostUpdateWork;
}

namespace
{
    // Game Assets places a StaticMeshActor or SkeletalMeshActor with the mesh at its root.
    struct FGameAssetsModel
    {
        UStaticMeshComponent* Still;
        USkeletalMeshComponent* Moving;

        explicit FGameAssetsModel(AActor* Actor)
            : Still(Cast<UStaticMeshComponent>(Actor->GetRootComponent())),
              Moving(Cast<USkeletalMeshComponent>(Actor->GetRootComponent())) {}

        UObject* Mesh() const
        {
            if (Still) return Still->GetStaticMesh();
            return Moving ? Moving->GetSkeletalMeshAsset() : nullptr;
        }

        int32 Forced() const { return Still ? Still->GetForcedLodModel() : Moving->GetForcedLOD(); }

        void Force(int32 Value) const
        {
            if (Still) Still->SetForcedLodModel(Value);
            else Moving->SetForcedLOD(Value);
        }
    };
}

void UGameAssetsLODComponent::OnRegister()
{
    Super::OnRegister();
    // A generated package may be missing on a teammate's machine.
    if (!GetOwner() || Generated || !Original) return;
    const FGameAssetsModel Model(GetOwner());
    if (Model.Mesh()) return;
    if (Model.Still) Model.Still->SetStaticMesh(Cast<UStaticMesh>(Original.Get()));
    if (Model.Moving) Model.Moving->SetSkinnedAssetAndUpdate(Cast<USkeletalMesh>(Original.Get()), false);
}

bool UGameAssetsLODComponent::ImportLevel(UObject* Mesh, int32 Index, const FString& File)
{
#if WITH_EDITOR
    // Interchange understands GLB. Wait for each level before appending the next.
    if (!Mesh || Index <= 0) return false;
    if (auto* Data = UInterchangeManager::CreateSourceData(File))
        return UInterchangeMeshUtilities::ImportCustomLod(Mesh, Index, Data, false).Get();
#endif
    return false;
}

bool UGameAssetsLODComponent::ConfigureActor(AActor* Actor, UObject* Source, UObject* Replacement,
                                              const TArray<float>& Limits, bool Distance, float Margin)
{
#if WITH_EDITOR
    if (!Actor || !Source || !Actor->GetWorld() || Actor->GetWorld()->IsGameWorld()) return false;
    auto* Control = Actor->FindComponentByClass<UGameAssetsLODComponent>();
    FGameAssetsModel Model(Actor);
    UObject* Expected = Control && Control->Generated ? Control->Generated.Get() : Source;
    if ((!Model.Still && !Model.Moving) || (Control && Control->Original != Source) || (!Control && !Replacement) ||
        Model.Mesh() != Expected || Model.Forced() != 0)
        return false;

    UObject* Target = Replacement ? Replacement : Source;
    Actor->Modify();
    Actor->GetRootComponent()->Modify();
    if (Model.Still)
    {
        if (!Cast<UStaticMesh>(Target)) return false;
        if (Model.Mesh() != Target && !Model.Still->SetStaticMesh(CastChecked<UStaticMesh>(Target))) return false;
    }
    else
    {
        auto* Skin = Cast<USkeletalMesh>(Target);
        if (!Skin || !Model.Moving->GetSkeletalMeshAsset() || Skin->GetSkeleton() != Model.Moving->GetSkeletalMeshAsset()->GetSkeleton()) return false;
        if (Model.Mesh() != Target) Model.Moving->SetSkinnedAssetAndUpdate(Skin, false);
    }

    if (Control) Control->Modify();
    if (!Replacement)
    {
        Actor->RemoveInstanceComponent(Control);
        Control->DestroyComponent();
        return true;
    }
    if (!Control)
    {
        Control = NewObject<UGameAssetsLODComponent>(Actor, NAME_None, RF_Transactional);
        Actor->AddInstanceComponent(Control);
        Control->RegisterComponent();
    }
    Control->Original = Source;
    Control->Generated = Replacement;
    Control->Thresholds = Limits;
    Control->bUseDistance = Distance;
    Control->Hysteresis = Margin;
    return true;
#else
    return false;
#endif
}

void UGameAssetsLODComponent::TickComponent(float Delta, ELevelTick TickType, FActorComponentTickFunction* Tick)
{
    Super::TickComponent(Delta, TickType, Tick);
    const FGameAssetsModel Model(GetOwner());
    if (!Model.Mesh() || Model.Forced() != LastForced)
    {
        // Gameplay took over. Leave its choice alone, even at EndPlay.
        LastForced = 0;
        SetComponentTickEnabled(false);
        return;
    }
    int32 Next = 0; // zero gives control back to the renderer
    if (Model.Mesh() == Generated)
    {
        const auto& Bounds = GetOwner()->GetRootComponent()->Bounds;
        // A shared mesh needs the most detailed level requested by any local player.
        for (auto It = GetWorld()->GetPlayerControllerIterator(); It; ++It)
        {
            auto* Player = It->Get();
            if (!Player || !Player->IsLocalController() || !Player->PlayerCameraManager) continue;
            const auto& View = Player->PlayerCameraManager->GetCameraCacheView();
            const float Value = bUseDistance ? FVector::Distance(Bounds.Origin, View.Location) :
                ComputeBoundsScreenSize(FVector4(Bounds.Origin, 1), Bounds.SphereRadius,
                                        FVector4(View.Location, 1), View.CalculateProjectionMatrix());
            const int32 Pick = 1 + GameAssets::Level(LastForced - 1, Value, Thresholds.GetData(),
                                                     Thresholds.Num(), bUseDistance, Hysteresis);
            Next = Next ? FMath::Min(Next, Pick) : Pick;
        }
    }
    if (Next != LastForced)
    {
        Model.Force(Next);
        LastForced = Next;
    }
}

void UGameAssetsLODComponent::EndPlay(const EEndPlayReason::Type Reason)
{
    if (!GetOwner()) return Super::EndPlay(Reason);
    const FGameAssetsModel Model(GetOwner());
    if (LastForced && Model.Mesh() && Model.Forced() == LastForced) Model.Force(0);
    LastForced = 0;
    Super::EndPlay(Reason);
}
