import json, subprocess, os
# 每项：文件名、样式参数、（可选）渲染时的环境变量（缅因猫的画布比别的猫高一截，放长耳朵）
P = [
 ("01黑", {"fur":"#1c1c1c","fur2":"#3a3a3a","pattern":"solid","iris":"#c9d97d"}),
 ("02奶牛", {"fur":"#1c1c1c","fur2":"#3a3a3a","pattern":"paws","pawColor":"#f7f6f2","iris":"#e8c04a"}),
 ("03橘", {"fur":"#e8913f","fur2":"#d0801f","pattern":"tabby","armEdgeColor":"#6e3d17","iris":"#6f8f3f"}),
 ("04狸花", {"fur":"#8d7b62","fur2":"#6f5d47","pattern":"tabby","armEdgeColor":"#6e3d17","iris":"#8fbf5a"}),
 ("05三花", {"fur":"#f6f3ea","fur2":"#e09a4d","fur3":"#2b2825","pattern":"calico","tailColor":"#2b2825","armEdgeColor":"#b08a5e","iris":"#d8a93a"}),
 ("06白", {"fur":"#f4f1e8","fur2":"#dcd9cf","pattern":"solid","armEdgeColor":"#b08a5e","iris":"#6fa8dc"}),
 ("07蓝灰", {"fur":"#6f7a88","fur2":"#5d6875","pattern":"solid","armEdgeColor":"#3c4249","iris":"#e8b93a"}),
 ("08汤姆", {"fur":"#7b8794","fur2":"#647080","pattern":"bicolor","pawColor":"#f6f4ee","armEdgeColor":"#3c4249","iris":"#e8b93a"}),
 ("09橘白", {"fur":"#e8913f","fur2":"#d0801f","pattern":"tabbyWhite","pawColor":"#f8f6ef","armEdgeColor":"#6e3d17","iris":"#6f8f3f"}),
 ("10奶油", {"fur":"#ecd9b0","fur2":"#d8bd8c","pattern":"tabby","armEdgeColor":"#b08a5e","iris":"#a8752c"}),
 ("11银渐层", {"fur":"#d0d3d1","fur2":"#d0d3d1","pattern":"solid","armEdgeColor":"#3c4249","iris":"#3f7f4f"}),
 ("12暹罗", {"fur":"#efe3cf","fur2":"#4a3a30","pattern":"point","earColor":"#4a3a30","tailColor":"#4a3a30","pawColor":"#4a3a30","iris":"#6fa8dc"}),
 ("13缅因", {"fur":"#aeb4b0","fur2":"#5c665f","fur3":"#8f968f","pattern":"mainecoon","pawColor":"#f2f1ea","armEdgeColor":"#3c4249","iris":"#8a9a4b"},
  {"SHOT_H": "546"}),
]
env = dict(os.environ); env.pop("ELECTRON_RUN_AS_NODE", None)
for item in P:
    name, props = item[0], item[1]
    extra = item[2] if len(item) > 2 else {}
    e = dict(env)
    e.pop("SHOT_H", None)
    e["TEST_PROPS"] = json.dumps(props)
    e.update(extra)
    subprocess.run(["./node_modules/electron/dist/electron.exe", "tools/pose_shot.js", "none", f"p-{name}", "1", "1"],
                   env=e, capture_output=True)
    print("ok", name, flush=True)
