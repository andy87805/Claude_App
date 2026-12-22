"""最小的 GLB 寫檔器：節點、蒙皮網格、動畫。"""
import json
import struct

import numpy as np

CT = {np.dtype(np.float32): 5126, np.dtype(np.uint8): 5121, np.dtype(np.uint16): 5123, np.dtype(np.uint32): 5125, np.dtype(np.int16): 5122}
TYPE = {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4", 16: "MAT4"}


class Glb:
    def __init__(self):
        self.doc = {"asset": {"version": "2.0", "generator": "aozora-volley"}, "scene": 0, "scenes": [{"nodes": []}],
                    "nodes": [], "meshes": [], "materials": [], "accessors": [], "bufferViews": [], "buffers": [{}]}
        self.bin = bytearray()
        self.mats = {}

    def accessor(self, arr, target=None, normalized=False, minmax=False):
        arr = np.ascontiguousarray(arr)
        while len(self.bin) % 4:
            self.bin.append(0)
        view = {"buffer": 0, "byteOffset": len(self.bin), "byteLength": arr.nbytes}
        if target:
            view["target"] = target
        self.bin += arr.tobytes()
        self.doc["bufferViews"].append(view)
        comps = 1 if arr.ndim == 1 else int(np.prod(arr.shape[1:]))
        acc = {"bufferView": len(self.doc["bufferViews"]) - 1, "componentType": CT[arr.dtype], "count": len(arr), "type": TYPE[comps]}
        if normalized:
            acc["normalized"] = True
        if minmax:
            flat = arr.reshape(len(arr), -1)
            acc["min"], acc["max"] = flat.min(0).tolist(), flat.max(0).tolist()
        self.doc["accessors"].append(acc)
        return len(self.doc["accessors"]) - 1

    def material(self, name, color=(0.8, 0.8, 0.8)):
        if name not in self.mats:
            self.mats[name] = len(self.doc["materials"])
            self.doc["materials"].append({"name": name, "pbrMetallicRoughness": {"baseColorFactor": [*color, 1], "metallicFactor": 0, "roughnessFactor": 0.8}})
        return self.mats[name]

    def primitive(self, mat, v, n, f, uv=None, uv1=None, joints=None, weights=None, color=None, morph=None):
        """權重與顏色用 8 位元存；位置、法線、UV 用 float32。"""
        a = {"POSITION": self.accessor(v.astype(np.float32), 34962, minmax=True)}
        if n is not None:
            a["NORMAL"] = self.accessor(n.astype(np.float32), 34962)
        if uv is not None:
            a["TEXCOORD_0"] = self.accessor(uv.astype(np.float32), 34962)
        if uv1 is not None:
            a["TEXCOORD_1"] = self.accessor(uv1.astype(np.float32), 34962)
        if color is not None:
            a["COLOR_0"] = self.accessor((np.clip(color, 0, 1) * 255).round().astype(np.uint8), 34962, normalized=True)
        if joints is not None:
            a["JOINTS_0"] = self.accessor(joints.astype(np.uint8), 34962)
            a["WEIGHTS_0"] = self.accessor(weights.astype(np.uint8), 34962, normalized=True)
        it = np.uint16 if len(v) < 65536 else np.uint32
        out = {"attributes": a, "indices": self.accessor(f.astype(it).ravel(), 34963), "material": mat}
        if morph:  # 每個變形目標是相對位移
            out["targets"] = [{"POSITION": self.accessor(d.astype(np.float32), 34962, minmax=True)} for d in morph]
        return out

    def mesh(self, name, prims, targets=None):
        m = {"name": name, "primitives": prims}
        if targets:
            m["weights"], m["extras"] = [0] * len(targets), {"targetNames": list(targets)}
        self.doc["meshes"].append(m)
        return len(self.doc["meshes"]) - 1

    def node(self, root=False, **kw):
        self.doc["nodes"].append(kw)
        i = len(self.doc["nodes"]) - 1
        if root:
            self.doc["scenes"][0]["nodes"].append(i)
        return i

    def animation(self, name, times, tracks):
        """tracks: [(node, 'rotation'|'translation', array)]"""
        tacc = self.accessor(times.astype(np.float32), minmax=True)
        samplers, channels = [], []
        for node, path, arr in tracks:
            if path == "rotation":
                acc = self.accessor(np.clip(np.round(arr * 32767), -32767, 32767).astype(np.int16), normalized=True)
            else:
                acc = self.accessor(arr.astype(np.float32))
            samplers.append({"input": tacc, "output": acc, "interpolation": "LINEAR"})
            channels.append({"sampler": len(samplers) - 1, "target": {"node": node, "path": path}})
        self.doc.setdefault("animations", []).append({"name": name, "samplers": samplers, "channels": channels})

    def save(self, path):
        while len(self.bin) % 4:
            self.bin.append(0)
        self.doc["buffers"][0] = {"byteLength": len(self.bin)}
        js = json.dumps(self.doc, separators=(",", ":"), ensure_ascii=False).encode()
        js += b" " * (-len(js) % 4)
        with open(path, "wb") as fh:
            fh.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(js) + 8 + len(self.bin)))
            fh.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
            fh.write(struct.pack("<II", len(self.bin), 0x004E4942) + self.bin)
