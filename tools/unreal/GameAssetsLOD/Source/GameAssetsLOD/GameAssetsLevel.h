#pragma once

// A crossed boundary has a separate return point. A camera cut can cross several at once.
namespace GameAssets
{
    inline int Level(int Current, float Value, const float* Limits, int Count, bool Distance, float Margin)
    {
        for (int I = 0; I < Count; ++I)
        {
            const float Band = I < Current ? -Margin : Margin;
            if (Distance ? Value < Limits[I] * (1 + Band) : Value > Limits[I] * (1 - Band))
                return I;
        }
        return Count;
    }
}
