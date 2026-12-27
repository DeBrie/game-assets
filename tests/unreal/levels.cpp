#include "GameAssetsLevel.h"
#include <cassert>

int main()
{
    const float Distance[] = {1000, 2000};
    const float Coverage[] = {0.25f, 0.125f};
    const float Steps[] = {100, 1001, 1200, 990, 2500, 1990, 1600, 800, 3000, 50};
    const int Expected[] = {0, 0, 1, 1, 2, 2, 1, 0, 2, 0};
    int ByDistance = 0, BySize = 0;
    for (int I = 0; I < 10; ++I)
    {
        ByDistance = GameAssets::Level(ByDistance, Steps[I], Distance, 2, true, 0.1f);
        BySize = GameAssets::Level(BySize, 250 / Steps[I], Coverage, 2, false, 0.1f);
        assert(ByDistance == Expected[I]);
        assert(BySize == Expected[I]);
    }
    assert(GameAssets::Level(0, 3000, nullptr, 0, true, 0.1f) == 0);
}
