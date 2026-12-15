#include "LightTransport.h"
#include <chrono>
#ifdef __wasm_simd128__
#include <wasm_simd128.h>
#endif

namespace city {
namespace {
using Clock = std::chrono::steady_clock;
float elapsed(Clock::time_point start) {
    return std::chrono::duration<float, std::milli>(Clock::now() - start).count();
}
float luma(V c) {
    return dot(c, {.2126f, .7152f, .0722f});
}
struct Optical {
    V albedo;
    float specular;
    V emission{};
};
Optical surface(int m) {
    switch (m) {
    case Road:
        return {{.115f, .128f, .15f}, .09f};
    case Granite:
        return {{.42f, .41f, .39f}, .07f};
    case Stone:
        return {{.63f, .53f, .41f}, .05f};
    case BlackSteel:
    case Band:
        return {{.16f, .18f, .21f}, .26f};
    case Glass:
        return {{.19f, .24f, .29f}, .54f, {.31f, .21f, .13f}};
    case BlueGlass:
        return {{.14f, .24f, .33f}, .59f, {.23f, .22f, .18f}};
    case GoldGlass:
        return {{.32f, .23f, .17f}, .49f, {.34f, .19f, .09f}};
    case Shop:
        return {{.32f, .28f, .23f}, .36f, {1.95f, 1.12f, .47f}};
    case Light:
        return {{.65f, .62f, .51f}, .02f, {9, 5, 2}};
    case Bronze:
        return {{.47f, .31f, .19f}, .33f};
    case Water:
        return {{.09f, .22f, .27f}, .64f};
    default:
        return {{.48f, .49f, .5f}, .045f};
    }
}
} // namespace
void LightTransport::extract() {
    patches.clear();
    grids.assign(city->vertices.size() / 4, Grid{});
    for (auto &r : city->ranges) {
        if (r.limit < 500)
            continue;
        for (int i = int(r.start); i < r.start + r.count; i += 4) {
            auto v = &city->vertices[i];
            V a = v[0].p, b = v[1].p, c = v[2].p, d = v[3].p;
            float area = .5f * len(cross(c - a, d - b));
            int material = int(v->material);
            if (material == Paint || material == Tactile || material == Curb)
                continue;
            if (material != Light && (area < 6 || len(b - a) < .8f || len(d - a) < .8f))
                continue;
            // Spend samples on the walkable streets and vignette locations.
            V center = (a + b + c + d) * .25f;
            bool focus = std::abs(center.x) < 134 && std::abs(center.z) < 240;
            float pitch = material == Shop ? 9.f : material == Road ? 12.f : 16.f;
            if (!focus)
                pitch *= 1.7f;
            if (center.y > 85)
                pitch *= 1.3f;
            bool triangle = len(c - b) < .001f;
            int u = std::max(1, int(std::round(len(b - a) / pitch)));
            int w = triangle ? 1 : std::max(1, int(std::round(len(d - a) / pitch)));
            grids[i / 4] = {int(patches.size()), u, w};
            Optical optics = surface(material);
            for (int row = 0; row < w; ++row)
                for (int col = 0; col < u; ++col) {
                    float s = (col + .5f) / u, t = (row + .5f) / w;
                    V p = mix(mix(a, b, s), mix(d, c, s), t);
                    patches.push_back({p + v->n * .035f, v->n, optics.albedo, optics.emission,
                                       area / (u * w), optics.specular});
                }
        }
    }
    for (auto &lamp : city->props[Lamp]) {
        auto m = lamp.m;
        patches.push_back({{m[12], m[13] + 4.26f, m[14]}, -Y, {}, {18, 9, 3}, .62f, 0});
    }
}
int LightTransport::find(V p, V direction, float distance) const {
    Hit hit = bvh.nearest(p, direction, distance);
    if (hit.face < 0)
        return -1;
    auto g = grids[hit.face];
    if (g.first < 0)
        return -2;
    auto v = &city->vertices[4 * hit.face];
    V delta = p + direction * hit.distance - v->p;
    auto cell = [&](V edge, int count) {
        return std::clamp(int(dot(delta, edge) / dot(edge, edge) * count), 0, count - 1);
    };
    return g.first + cell(v[1].p - v->p, g.u) + g.u * cell(v[3].p - v->p, g.v);
}
void LightTransport::link() {
    Random rng{1447};
    for (auto &s : patches) {
        V u = unit(cross(s.n, std::abs(s.n.y) > .95f ? X : Y)), v = cross(s.n, u);
        float phase = 2 * pi * rng.real();
        // Cosine-weighted Fibonacci hemisphere. Geometry and visibility are
        // immutable, so all three gathers and subsequent sun updates reuse it.
        for (int k = 0; k < rays; ++k) {
            float r2 = (k + .5f) / rays, phi = phase + k * 2.39996323f;
            V d = (u * std::cos(phi) + v * std::sin(phi)) * std::sqrt(r2) + s.n * std::sqrt(1 - r2);
            s.links[k] = find(s.p, d);
            if (s.links[k] == -1 && d.y > 0)
                s.sky += 1.f / rays;
        }
    }
}
void LightTransport::prepare(const City &mesh) {
    auto start = Clock::now();
    city = &mesh;
    bvh.build(mesh);
    extract();
    link();
    total.resize(patches.size());
    previous.resize(patches.size());
    next.resize(patches.size());
    stats.patches = float(patches.size());
    stats.nodes = float(bvh.size());
    stats.buildMs = elapsed(start);
}
void LightTransport::solve(Lighting l) {
    auto start = Clock::now();
    float area = 0;
    std::fill_n(stats.energy, 4, 0.f);
    std::fill(next.begin(), next.end(), V{});
    for (size_t i = 0; i < patches.size(); ++i) {
        auto &s = patches[i];
        float mu = std::max(0.f, dot(s.n, l.sun));
        if (l.sun.y <= 0 || (mu > 0 && bvh.shadow(s.p, l.sun)))
            mu = 0;
        if (mu > 0 && s.specular > .08f) {
            V reflected = s.n * (2 * mu) - l.sun;
            int j = find(s.p, reflected);
            if (j >= 0) {
                auto &receiver = patches[j];
                float jacobian = std::min(1.85f, s.area / receiver.area);
                next[j] += l.direct * receiver.albedo * (mu * s.specular * jacobian);
            }
        }
        previous[i] = s.emission * l.electric + s.albedo * (l.direct * mu + l.sky * s.sky);
        total[i] = previous[i];
        area += s.area;
        stats.energy[0] += s.area * luma(previous[i]);
    }
    for (int b = 1; b <= 3; ++b) {
        for (size_t i = 0; i < patches.size(); ++i) {
            const Patch &s = patches[i];
            V gathered{};
            for (int j : s.links)
                if (j >= 0)
                    gathered += previous[j];
            next[i] += gathered * s.albedo * (1.f / rays);
            total[i] += next[i];
            stats.energy[b] += s.area * luma(next[i]);
        }
        next.swap(previous);
        std::fill(next.begin(), next.end(), V{});
    }
    for (float &energy : stats.energy)
        energy /= std::max(1.f, area);
    project();
    stats.solveMs = elapsed(start);
}
// Real SH up to degree 2, projected onto the clamped cosine kernel divided
// by pi. The addition theorem allows the constants to be folded into the
// nine polynomial coefficients, leaving just a dot product on the GPU.
void LightTransport::project() {
    constexpr float step = 900.f / (nx - 1);
    constexpr int count = nx * ny * nz;
    probes.assign(count * planes * 4, 0);
    std::vector<float> weight(count, 0);
    for (size_t j = 0; j < patches.size(); ++j) {
        const auto &s = patches[j];
        V rgb = total[j];
        if (luma(rgb) < .0001f)
            continue;
        float range = s.area < 2 ? 27.f : 46.f;
        int xmin = std::max(0, int((s.p.x + 450 - range) / step));
        int xmax = std::min(nx - 1, int((s.p.x + 450 + range) / step));
        int zmin = std::max(0, int((s.p.z + 450 - range) / step));
        int zmax = std::min(nz - 1, int((s.p.z + 450 + range) / step));
        for (int y = 0; y < ny; ++y) {
            float height = .85f + y * y;
            if (std::abs(s.p.y - height) >= range)
                continue;
            for (int z = zmin; z <= zmax; ++z)
                for (int x = xmin; x <= xmax; ++x) {
                    V d = s.p - V{x * step - 450, height, z * step - 450};
                    float r2 = dot(d, d);
                    if (r2 > range * range || r2 < .0001f)
                        continue;
                    d = d * (1.f / std::sqrt(r2));
                    float mu = -dot(s.n, d);
                    if (mu <= 0)
                        continue;
                    float falloff = 1 - r2 / (range * range);
                    float w = mu * s.area * falloff * falloff / (r2 + .22f * s.area);
                    int index = x + nx * (y + ny * z);
                    weight[index] += w;
                    const float basis[9] = {1,
                                            2 * d.x,
                                            2 * d.y,
                                            2 * d.z,
                                            3.75f * d.x * d.y,
                                            3.75f * d.y * d.z,
                                            3.75f * d.z * d.x,
                                            .9375f * (d.x * d.x - d.y * d.y),
                                            .3125f * (3 * d.z * d.z - 1)};
                    // Accumulate probe-major, then transpose into seven RGBA slabs.
                    float *dst = probes.data() + 28 * index;
                    for (int k = 0; k < 9; ++k) {
                        V c = rgb * (basis[k] * w);
                        dst[k * 3] += c.x;
                        dst[k * 3 + 1] += c.y;
                        dst[k * 3 + 2] += c.z;
                    }
                }
        }
    }
    std::vector<float> texture(probes.size());
    stats.mean = 0;
    for (int i = 0; i < count; ++i) {
        float scale = 1.f / std::max(4.f, weight[i]);
        const float *src = &probes[i * 28];
        stats.mean += luma({src[0], src[1], src[2]}) * scale;
        for (int k = 0; k < planes; ++k) {
            float *out = texture.data() + 4 * (i + k * count);
#ifdef __wasm_simd128__
            wasm_v128_store(out, wasm_f32x4_mul(wasm_v128_load(src + 4 * k), wasm_f32x4_splat(scale)));
#else
            for (int c = 0; c < 4; ++c)
                out[c] = src[k * 4 + c] * scale;
#endif
        }
    }
    stats.mean /= count;
    probes.swap(texture);
}
} // namespace city
