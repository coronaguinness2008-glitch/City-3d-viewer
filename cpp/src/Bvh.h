#pragma once
#include "CityGenerator.h"

namespace city {
struct Hit {
    float distance;
    int face = -1;
};
class Bvh {
    struct Bounds {
        V lo{1e8f, 1e8f, 1e8f}, hi{-1e8f, -1e8f, -1e8f};
        void include(V p) {
            lo = vmin(lo, p);
            hi = vmax(hi, p);
        }
        void include(Bounds b) {
            include(b.lo);
            include(b.hi);
        }
    };
    struct Node {
        Bounds box;
        int index, count;
    };
    struct Item {
        Bounds box;
        int face;
    };
    std::vector<Node> nodes;
    std::vector<Item> items;
    const Vertex *mesh = nullptr;
    int fineRoot = -1;
    int split(int first, int end, int depth = 0);
    int detail(int first, int end);
    bool trace(int root, V o, V d, Hit &hit, bool any) const;

  public:
    void build(const City &city);
    Hit nearest(V o, V d, float limit = 1000, bool fine = false) const;
    bool shadow(V o, V d, float limit = 1000) const;
    size_t size() const { return nodes.size(); }
};
} // namespace city
