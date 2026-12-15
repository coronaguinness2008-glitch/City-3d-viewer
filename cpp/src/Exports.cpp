#include "LightTransport.h"
#ifdef __EMSCRIPTEN__
#include <emscripten/emscripten.h>
#define API extern "C" EMSCRIPTEN_KEEPALIVE
#else
#define API extern "C"
#endif

using namespace city;
namespace {
City model;
LightTransport gi;
V feet;
static_assert(sizeof(Stats) == 9 * sizeof(float));
static_assert(sizeof(Footprint) == 27 * sizeof(float));
} // namespace
API void generate(uint32_t seed) {
    model.generate(seed);
}
API int buildings() {
    return int(model.buildings);
}
API int vertex_count() {
    return int(model.vertices.size());
}
API Vertex *vertices() {
    return model.vertices.data();
}
API int range_count() {
    return int(model.ranges.size());
}
API Range *ranges() {
    return model.ranges.data();
}
API int prop_count(unsigned int id) {
    return id < PropCount ? int(model.props[id].size()) : 0;
}
API Matrix *matrices(unsigned int id) {
    return id < PropCount ? model.props[id].data() : nullptr;
}
API int shape_count() {
    return int(model.collision.shapes.size());
}
API Footprint *shapes() {
    return model.collision.shapes.data();
}
API Footprint *allocate_shapes(unsigned int count) {
    model.collision.shapes.resize(count);
    return shapes();
}
API void index_shapes() {
    model.collision.index();
}
API V *move_player(float x, float z, float dx, float dz) {
    feet = model.collision.move({x, 0, z}, {dx, 0, dz});
    return &feet;
}
API void prepare_gi() {
    gi.prepare(model);
}
API void solve_gi(float x, float y, float z, float sr, float sg, float sb, float ar, float ag, float ab,
                  float emission) {
    gi.solve({unit({x, y, z}), {sr, sg, sb}, {ar, ag, ab}, emission});
}
API float *probes() {
    return gi.probes.data();
}
API Stats *stats() {
    return &gi.stats;
}
