// Fast path for country extracts. Index only the node IDs used by selected ways.
// The sorted Geofabrik snapshot is read three times to bound scratch disk use.
#include <osmium/io/pbf_input.hpp>
#include <osmium/io/reader.hpp>
#include <osmium/visitor.hpp>
#include <algorithm>
#include <charconv>
#include <cmath>
#include <iostream>
#include <map>
#include <set>
#include <string_view>
#include <unordered_map>
#include <zlib.h>

using namespace std;
using Tags = osmium::TagList;
using Id = int64_t;
constexpr int N = 8192;
constexpr unsigned SHIFT = 20;
constexpr unsigned MASK = (1 << SHIFT) - 1;
struct Block {
    // The high bits address this block. Only store the low bits and
    // stream the sorted nodes against this sorted list on pass two.
    vector<unsigned> ids;
    vector<osmium::Location> locations;
    size_t cursor = 0;
};
vector<Block> blocks;
struct Cell {
    int region, bucket;
};
unordered_map<int, Cell> cells;
map<int, gzFile> files;

bool oneOf(const char *v, initializer_list<string_view> allowed) {
    return v && find(allowed.begin(), allowed.end(), string_view(v)) != allowed.end();
}
#include "selectors.hpp"

bool road(const Tags &t) {
    if (!highway(t) || oneOf(t["area"], {"yes"}) || oneOf(t["motorroad"], {"yes"}))
        return false;
    return oneOf(t["bicycle"], {"yes", "designated", "permissive"}) ||
           (!oneOf(t["access"], {"private", "no"}) && !oneOf(t["bicycle"], {"no", "dismount", "private"}));
}
bool crossing(const Tags &t) {
    return oneOf(t["highway"], {"crossing"}) &&
           (marked(t) || (t["crossing:markings"] && !oneOf(t["crossing:markings"], {"no"})));
}
void quote(string &s, const char *p) {
    s += '"';
    for (; *p; ++p) {
        if (*p == '"' || *p == '\\')
            s += '\\';
        if (static_cast<unsigned char>(*p) < 32) {
            char escaped[7];
            snprintf(escaped, 7, "\\u%04x", unsigned(*p));
            s += escaped;
        } else
            s += *p;
    }
    s += '"';
}
string attributes(const Tags &tags, initializer_list<const char *> keep) {
    string s = "{";
    for (auto k : keep)
        if (auto v = tags[k]) {
            if (s.size() != 1)
                s += ',';
            quote(s, k);
            s += ':';
            quote(s, v);
        }
    return s + "}";
}
void emit(int tile, const string &row) {
    auto &f = files[cells.at(tile).bucket];
    if (!f) {
        f = gzopen((to_string(cells.at(tile).bucket) + ".gz").c_str(), "wb1");
        if (!f)
            throw runtime_error("Cannot open tile bucket");
    }
    if (gzprintf(f, "%d ", tile) <= 0 || !gzwrite(f, row.data(), row.size()) || gzputc(f, '\n') < 0)
        throw runtime_error("Tile bucket write failed");
}
struct Feature {
    string pts = "[";
    set<int> keys;
    double a = 0, b = 0;
    void add(int x, int y) {
        int key = y * N + x;
        if (cells.count(key))
            keys.insert(key);
        // A missing z10 parent can span z13 tiles that are already packaged.
        // Match it independently so those children's landmarks are kept.
        int parent = -1 - ((y / 8) * N + (x / 8));
        if (cells.count(parent))
            keys.insert(parent);
    }
    void point(Id id, osmium::Location location) {
        double lon = location.lon(), lat = location.lat();
        double x = (lon + 180) * N / 360, y = (1 - asinh(tan(lat * M_PI / 180)) / M_PI) * N / 2;
        add(floor(x), floor(y));
        if (pts.size() > 1) {
            pts += ',';
            for (int j = floor(min(a, x)) + 1; j <= max(a, x); ++j) {
                int row = floor(b + (j - a) / (x - a) * (y - b));
                add(j - 1, row);
                add(j, row);
            }
            for (int j = floor(min(b, y)) + 1; j <= max(b, y); ++j) {
                int col = floor(a + (j - b) / (y - b) * (x - a));
                add(col, j - 1);
                add(col, j);
            }
        }
        a = x;
        b = y;
        char buf[64];
        auto out = to_chars(buf, buf + 64, lon, chars_format::fixed, 7).ptr;
        *out++ = ',';
        out = to_chars(out, buf + 64, lat, chars_format::fixed, 7).ptr;
        pts += "[" + to_string(id) + ",";
        pts.append(buf, out);
        pts += ']';
    }
    void write(Id id, const Tags &t, char kind, bool isRoad, bool cross, bool extra) {
        if (keys.empty())
            return;
        pts += ']';
        string suffix = "\"," + to_string(id) + ",";
        string detail;
        if (extra)
            detail = string("[\"") + kind + suffix + attributes(t, extraTags) + "," + pts + "]";
        // Each pack needs a local copy of any way crossing regional boundaries.
        map<int, int> homes;
        for (int key : keys) {
            if (key < 0) {
                if (extra &&
                    (oneOf(t["power"], {"tower"}) || oneOf(t["generator:source"], {"wind"}) ||
                     oneOf(t["man_made"], {"tower", "mast", "water_tower", "lighthouse"}) || t["aerialway"]))
                    emit(key, detail);
                continue;
            }
            auto [home, first] = homes.emplace(cells.at(key).region, key);
            if (first) {
                if (isRoad)
                    emit(key, "[\"r" + suffix + attributes(t, roadTags) + "," + pts + "]");
                if (cross)
                    emit(key, "[\"c" + suffix + attributes(t, crossingTags) + "," + pts + "]");
                if (extra)
                    emit(key, detail);
            } else {
                string prefix = "\"," + to_string(home->second) + ",";
                if (isRoad)
                    emit(key, "[\"R" + prefix + to_string(id) + "]");
                if (extra)
                    emit(key, "[\"D" + prefix + to_string(2 * id + (kind == 'w')) + "]");
            }
        }
    }
};
struct Collector : osmium::handler::Handler {
    bool indexing = true;
    Id last = 0;
    void node(const osmium::Node &node) {
        auto id = node.id();
        if (id <= last)
            throw runtime_error("Expected sorted snapshot");
        last = id;
        size_t k = id >> SHIFT;
        if (k < blocks.size()) {
            auto &block = blocks[k];
            if (block.cursor < block.ids.size() && block.ids[block.cursor] == (id & MASK)) {
                block.locations[block.cursor++] = node.location();
            }
        }
        auto &t = node.tags();
        if (t.empty())
            return;
        bool cross = crossing(t), extra = nodeExtra(t);
        if (!cross && !extra)
            return;
        Feature f;
        f.point(id, node.location());
        f.write(id, t, 'n', false, cross, extra);
    }
    void way(const osmium::Way &way) {
        auto &t = way.tags();
        bool r = road(t), extra = wayExtra(t);
        if ((!r && !extra) || way.nodes().size() < 2)
            return;
        if (indexing) {
            for (auto &n : way.nodes()) {
                size_t k = n.ref() >> SHIFT;
                if (k >= blocks.size())
                    blocks.resize(k + 1);
                blocks[k].ids.push_back(n.ref() & MASK);
            }
            return;
        }
        Feature f;
        for (auto &n : way.nodes()) {
            auto &block = blocks.at(n.ref() >> SHIFT);
            auto it = lower_bound(block.ids.begin(), block.ids.end(), n.ref() & MASK);
            f.point(n.ref(), block.locations.at(it - block.ids.begin()));
        }
        f.write(way.id(), t, 'w', r, false, extra);
    }
};
int main(int argc, char **argv) {
    if (argc != 2)
        return 1;
    int key, region, bucket;
    while (cin >> key >> region >> bucket)
        cells[key] = {region, bucket};
    if (cells.empty())
        throw runtime_error("No coverage");
    Collector handler;
    auto scan = [&](auto bits) {
        osmium::io::Reader reader(argv[1], bits, osmium::io::read_meta::no);
        osmium::apply(reader, handler);
        reader.close();
    };
    cerr << "Indexing ways for " << cells.size() << " tiles" << endl;
    scan(osmium::osm_entity_bits::way);
    size_t count = 0;
    for (auto &block : blocks) {
        auto &ids = block.ids;
        sort(ids.begin(), ids.end());
        ids.erase(unique(ids.begin(), ids.end()), ids.end());
        ids.shrink_to_fit();
        block.locations.resize(ids.size());
        count += ids.size();
    }
    if (!count)
        throw runtime_error("No matching ways in extract");
    cerr << "Locating " << count << " referenced nodes" << endl;
    handler.indexing = false;
    scan(osmium::osm_entity_bits::node);
    for (auto &block : blocks)
        if (block.cursor != block.ids.size())
            throw runtime_error("Missing referenced node");
    cerr << "Writing ways" << endl;
    scan(osmium::osm_entity_bits::way);
    for (auto [k, f] : files)
        if (gzclose(f) != Z_OK)
            throw runtime_error("Bucket close failed");
    cerr << "Finished collection" << endl;
}
