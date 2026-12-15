#pragma once
#include "Collision.h"

namespace city {
// Stable material and instance ids shared with SurfaceShaders and Props.
enum Mat {
    Road,
    Granite,
    Paint,
    Tactile,
    Curb,
    Stone,
    BlackSteel,
    Aluminium,
    Bronze,
    Concrete,
    Glass,
    BlueGlass,
    GoldGlass,
    Shop,
    Band,
    Light,
    Red,
    Water,
    Soil,
    Sign,
    Timber,
    Foliage,
    Globe,
    Green,
    Rubber,
    CarPaint,
    LeafCard,
    Screen,
    Stripe,
    Accent,
    Banner,
    Direction
};
enum Prop { Tree, Lamp, Signal, Bollard, Bench, Shelter, Shrub, Car, PropCount };
struct Vertex {
    V p, n;
    float u, v, material, ao;
};
static_assert(sizeof(Vertex) == 10 * sizeof(float));
struct Matrix {
    float m[16];
};
struct Range {
    float start, count, x, z, radius, limit;
};
struct City {
    std::vector<Vertex> vertices;
    std::vector<Range> ranges;
    std::array<std::vector<Matrix>, PropCount> props;
    Collision collision;
    int buildings = 0;
    void generate(uint32_t seed);
};
} // namespace city
