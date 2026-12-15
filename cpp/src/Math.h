#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>

namespace city {
constexpr float pi = 3.14159265359f;
struct V {
    float x = 0, y = 0, z = 0;
    V operator+(V b) const { return {x + b.x, y + b.y, z + b.z}; }
    V operator-(V b) const { return {x - b.x, y - b.y, z - b.z}; }
    V operator-() const { return {-x, -y, -z}; }
    V operator*(float s) const { return {x * s, y * s, z * s}; }
    V operator*(V b) const { return {x * b.x, y * b.y, z * b.z}; }
    V &operator+=(V b) { return *this = *this + b; }
    float operator[](int i) const { return i == 0 ? x : (i == 1 ? y : z); }
};
inline float dot(V a, V b) {
    return a.x * b.x + a.y * b.y + a.z * b.z;
}
inline V cross(V a, V b) {
    return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
inline float len(V a) {
    return std::sqrt(dot(a, a));
}
inline V unit(V a) {
    return a * (1.f / std::max(len(a), 1.e-7f));
}
inline V vmin(V a, V b) {
    return {std::min(a.x, b.x), std::min(a.y, b.y), std::min(a.z, b.z)};
}
inline V vmax(V a, V b) {
    return {std::max(a.x, b.x), std::max(a.y, b.y), std::max(a.z, b.z)};
}
inline float sat(float v) {
    return std::clamp(v, 0.f, 1.f);
}
inline V mix(V a, V b, float t) {
    return a + (b - a) * t;
}
inline V up(float y) {
    return {0, y, 0};
}
inline V polar(float angle, float r = 1) {
    return {std::cos(angle) * r, 0, std::sin(angle) * r};
}
constexpr V Y{0, 1, 0}, X{1, 0, 0}, Z{0, 0, 1};
struct Random {
    uint32_t state;
    uint32_t next() {
        state ^= state << 13;
        state ^= state >> 17;
        return state ^= state << 5;
    }
    float real() { return float(next() >> 8) * (1.f / 16777216.f); }
};
} // namespace city
