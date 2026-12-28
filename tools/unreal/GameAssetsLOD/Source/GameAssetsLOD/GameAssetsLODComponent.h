#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "GameAssetsLODComponent.generated.h"

// Only installed on a single-mesh actor by the editor. No runtime file or Python access.
UCLASS()
class GAMEASSETSLOD_API UGameAssetsLODComponent : public UActorComponent
{
    GENERATED_BODY()

public:
    UGameAssetsLODComponent();
    virtual void OnRegister() override;
    virtual void TickComponent(float Delta, ELevelTick TickType, FActorComponentTickFunction* Tick) override;
    virtual void EndPlay(const EEndPlayReason::Type Reason) override;

    UPROPERTY(VisibleAnywhere, Category="Game Assets")
    TObjectPtr<UObject> Original;

    UPROPERTY(VisibleAnywhere, Category="Game Assets")
    TObjectPtr<UObject> Generated;

    UPROPERTY(VisibleAnywhere, Category="Game Assets")
    TArray<float> Thresholds;

    UPROPERTY(VisibleAnywhere, Category="Game Assets")
    bool bUseDistance = false;

    UPROPERTY(VisibleAnywhere, Category="Game Assets")
    float Hysteresis = 0.1f;

    UFUNCTION(BlueprintCallable, Category="Game Assets")
    static bool ImportLevel(UObject* Mesh, int32 Index, const FString& File);

    // A null replacement restores the original and removes the component.
    UFUNCTION(BlueprintCallable, Category="Game Assets")
    static bool ConfigureActor(AActor* Actor, UObject* Source, UObject* Replacement,
                               const TArray<float>& Limits, bool Distance, float Margin);

private:
    int32 LastForced = 0;
};
