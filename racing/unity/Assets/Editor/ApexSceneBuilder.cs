using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Rendering.Universal.ShaderGUI;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using Object = UnityEngine.Object;

namespace Apex.EditorTools
{
    /// <summary>
    /// 一鍵把 Blender 匯出的模型/貼圖/音效組成可玩的場景：
    /// URP 設定、貼圖匯入設定、PBR 材質、賽車 Prefab、賽道碰撞與路面、燈光、後製、樹木合併、場景存檔。
    /// 選單：Apex ▸ Build Everything。CI：-executeMethod Apex.EditorTools.ApexBuild.CIBuild
    /// </summary>
    public static class ApexSceneBuilder
    {
        const string Art = "Assets/Art";
        const string TexDir = Art + "/Textures";
        const string MatDir = Art + "/Materials";
        const string GenDir = Art + "/Generated";
        const string CarFbx = Art + "/Models/FormulaCar.fbx";
        const string TrackFbx = Art + "/Models/Track.fbx";
        const string PrefabPath = "Assets/Prefabs/FormulaCar.prefab";
        public const string ScenePath = "Assets/Scenes/Race.unity";
        const string SettingsDir = "Assets/Settings";

        [MenuItem("Apex/Build Everything", priority = 0)]
        public static void BuildEverything()
        {
            try
            {
                EditorUtility.DisplayProgressBar("Apex", "Project settings", 0.05f);
                SetupProject();
                EditorUtility.DisplayProgressBar("Apex", "Import settings", 0.15f);
                ConfigureImports();
                EditorUtility.DisplayProgressBar("Apex", "Materials", 0.3f);
                var mats = CreateMaterials();
                EditorUtility.DisplayProgressBar("Apex", "Car prefab", 0.5f);
                var prefab = BuildCarPrefab(mats);
                EditorUtility.DisplayProgressBar("Apex", "Scene", 0.7f);
                BuildScene(prefab, mats);
                Debug.Log("[Apex] 完成：" + ScenePath);
            }
            finally
            {
                EditorUtility.ClearProgressBar();
            }
        }

        static void EnsureDir(string path)
        {
            if (AssetDatabase.IsValidFolder(path)) return;
            string parent = Path.GetDirectoryName(path).Replace('\\', '/');
            EnsureDir(parent);
            AssetDatabase.CreateFolder(parent, Path.GetFileName(path));
        }

        // ------------------------------------------------------------ 專案設定（URP、WebGL、色彩空間）
        public static void SetupProject()
        {
            EnsureDir(SettingsDir);
            string urpPath = SettingsDir + "/URP.asset";
            var urp = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(urpPath);
            if (!urp)
            {
                urp = UniversalRenderPipelineAsset.Create();
                AssetDatabase.CreateAsset(urp, urpPath);
                urp.LoadBuiltinRendererData(RendererType.UniversalRenderer); // 建立 Renderer 並掛上後製資源
            }
            urp.supportsHDR = true;
            urp.msaaSampleCount = 4;
            urp.renderScale = 1f;
            urp.shadowDistance = 320f;
            urp.shadowCascadeCount = 4;
            urp.mainLightShadowmapResolution = 4096;
            var so = new SerializedObject(urp);
            SetProp(so, "m_SoftShadowsSupported", true);
            SetProp(so, "m_MainLightShadowsSupported", true);
            SetProp(so, "m_AdditionalLightShadowsSupported", false);
            so.ApplyModifiedPropertiesWithoutUndo();
            EditorUtility.SetDirty(urp);

            GraphicsSettings.defaultRenderPipeline = urp;
            int current = QualitySettings.GetQualityLevel();
            for (int i = 0; i < QualitySettings.names.Length; i++)
            {
                QualitySettings.SetQualityLevel(i, false);
                QualitySettings.renderPipeline = urp;
            }
            QualitySettings.SetQualityLevel(current, false);

            PlayerSettings.companyName = "Apex";
            PlayerSettings.productName = "Apex Formula";
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.runInBackground = true;
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Brotli;
            PlayerSettings.WebGL.decompressionFallback = true;   // GitHub Pages 不送 Content-Encoding，要靠這個
            PlayerSettings.WebGL.dataCaching = true;
            PlayerSettings.WebGL.initialMemorySize = 512;
            PlayerSettings.WebGL.maximumMemorySize = 2048;
            PlayerSettings.WebGL.exceptionSupport = WebGLExceptionSupport.ExplicitlyThrownExceptionsOnly;
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.WebGL, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.WebGL, new[] { GraphicsDeviceType.OpenGLES3 });
            AssetDatabase.SaveAssets();
        }

        static void SetProp(SerializedObject so, string name, bool value)
        {
            var p = so.FindProperty(name);
            if (p != null) p.boolValue = value;
        }

        // ------------------------------------------------------------ 匯入設定
        public static void ConfigureImports()
        {
            foreach (var guid in AssetDatabase.FindAssets("t:Texture2D", new[] { TexDir }))
            {
                string path = AssetDatabase.GUIDToAssetPath(guid);
                var ti = (TextureImporter)AssetImporter.GetAtPath(path);
                if (ti == null) continue;
                string n = Path.GetFileNameWithoutExtension(path);
                bool normal = n.EndsWith("_normal");
                bool mask = n.EndsWith("_mask");
                ti.textureType = normal ? TextureImporterType.NormalMap : TextureImporterType.Default;
                ti.sRGBTexture = !normal && !mask;
                ti.mipmapEnabled = true;
                ti.anisoLevel = n.StartsWith("road") || n.StartsWith("kerb") || n.StartsWith("asphalt") ? 8 : 4;
                ti.wrapMode = TextureWrapMode.Repeat;
                ti.maxTextureSize = 2048;
                ti.alphaSource = n.StartsWith("fence") || n.StartsWith("smoke") || mask
                    ? TextureImporterAlphaSource.FromInput : TextureImporterAlphaSource.None;
                ti.alphaIsTransparency = n.StartsWith("fence") || n.StartsWith("smoke");
                ti.SaveAndReimport();
            }
            foreach (var p in new[] { CarFbx, TrackFbx })
            {
                var mi = (ModelImporter)AssetImporter.GetAtPath(p);
                if (mi == null) throw new Exception("找不到 " + p + "，請先執行 racing/blender/build_all.sh");
                mi.globalScale = 1f;
                mi.useFileScale = true;
                mi.bakeAxisConversion = true;
                mi.importCameras = false;
                mi.importLights = false;
                mi.importAnimation = false;
                mi.animationType = ModelImporterAnimationType.None;
                mi.importNormals = ModelImporterNormals.Import;
                mi.importTangents = ModelImporterTangents.CalculateMikk;
                mi.meshCompression = ModelImporterMeshCompression.Off;
                mi.indexFormat = ModelImporterIndexFormat.Auto;
                mi.isReadable = p == TrackFbx;   // 樹木合併需要讀取網格
                mi.materialImportMode = ModelImporterMaterialImportMode.ImportStandard;
                mi.SaveAndReimport();
            }
            foreach (var guid in AssetDatabase.FindAssets("t:AudioClip", new[] { "Assets/Audio" }))
            {
                string path = AssetDatabase.GUIDToAssetPath(guid);
                var ai = (AudioImporter)AssetImporter.GetAtPath(path);
                var s = ai.defaultSampleSettings;
                s.loadType = AudioClipLoadType.DecompressOnLoad;
                s.compressionFormat = AudioCompressionFormat.Vorbis;
                s.quality = 0.75f;
                ai.defaultSampleSettings = s;
                ai.SaveAndReimport();
            }
        }

        // ------------------------------------------------------------ 材質
        static Texture2D Tex(string name) => AssetDatabase.LoadAssetAtPath<Texture2D>($"{TexDir}/{name}.jpg")
                                             ?? AssetDatabase.LoadAssetAtPath<Texture2D>($"{TexDir}/{name}.png");

        class MatDef
        {
            public string shader = "Universal Render Pipeline/Lit";
            public Color color = Color.white;
            public float metallic, smoothness = 0.5f;
            public string tex;            // 前綴：tex_albedo / tex_normal / tex_mask
            public float tiling = 1f;
            public float normalScale = 1f;
            public string detail;         // 細節貼圖前綴
            public float detailTiling = 1f;
            public bool clearCoat, alphaClip, doubleSided, instancing;
            public Color emission = Color.black;
        }

        static readonly Dictionary<string, MatDef> Defs = new Dictionary<string, MatDef>
        {
            // 賽道
            ["Road"] = new MatDef { tex = "road", detail = "asphalt_detail", detailTiling = 9.3f, smoothness = 1f },
            ["Kerb"] = new MatDef { tex = "kerb", smoothness = 1f },
            ["Apron"] = new MatDef { tex = "asphalt_detail", color = new Color(0.5f, 0.5f, 0.52f), smoothness = 0.2f, tiling = 1.3f },
            ["Grass"] = new MatDef { tex = "grass", smoothness = 1f },
            ["Terrain"] = new MatDef { tex = "grass", color = new Color(0.85f, 0.9f, 0.8f), smoothness = 1f },
            ["Gravel"] = new MatDef { tex = "gravel", smoothness = 1f },
            ["Concrete"] = new MatDef { tex = "concrete", smoothness = 1f },
            ["TyreWall"] = new MatDef { tex = "tyrewall", smoothness = 0.35f },
            ["Fence"] = new MatDef { tex = "fence", metallic = 0.7f, smoothness = 0.45f, alphaClip = true, doubleSided = true, tiling = 1f },
            ["Metal"] = new MatDef { color = new Color(0.6f, 0.6f, 0.62f), metallic = 1f, smoothness = 0.65f },
            ["LinePaint"] = new MatDef { color = new Color(0.86f, 0.86f, 0.84f), smoothness = 0.45f },
            ["Crowd"] = new MatDef { tex = "crowd", smoothness = 0.1f, tiling = 1f },
            ["Roof"] = new MatDef { color = new Color(0.85f, 0.86f, 0.88f), metallic = 0.6f, smoothness = 0.6f },
            ["Glass"] = new MatDef { color = new Color(0.05f, 0.07f, 0.09f), metallic = 0.9f, smoothness = 0.95f },
            ["BuildingWhite"] = new MatDef { color = new Color(0.82f, 0.82f, 0.8f), smoothness = 0.35f },
            ["Gantry"] = new MatDef { color = new Color(0.12f, 0.12f, 0.14f), metallic = 0.8f, smoothness = 0.5f },
            ["Bark"] = new MatDef { color = new Color(0.22f, 0.15f, 0.09f), smoothness = 0.1f, instancing = true },
            ["Foliage"] = new MatDef { color = new Color(0.09f, 0.2f, 0.07f), smoothness = 0.08f, instancing = true },
            // 賽車
            ["Paint_Primary"] = new MatDef { shader = "Universal Render Pipeline/Complex Lit", color = new Color(0.02f, 0.06f, 0.2f), metallic = 0.45f, smoothness = 0.55f, clearCoat = true },
            ["Paint_Accent"] = new MatDef { shader = "Universal Render Pipeline/Complex Lit", color = new Color(1f, 0.32f, 0.02f), metallic = 0.2f, smoothness = 0.5f, clearCoat = true },
            ["Paint_White"] = new MatDef { shader = "Universal Render Pipeline/Complex Lit", color = new Color(0.85f, 0.85f, 0.85f), smoothness = 0.5f, clearCoat = true },
            ["Carbon"] = new MatDef { tex = "carbon", tiling = 10f, smoothness = 1f, normalScale = 0.6f },
            ["Black_Matte"] = new MatDef { color = new Color(0.02f, 0.02f, 0.02f), smoothness = 0.25f },
            ["Inlet_Dark"] = new MatDef { color = Color.black, smoothness = 0.05f },
            ["Tyre"] = new MatDef { tex = "rubber", tiling = 1f, smoothness = 1f },
            ["TyreBand"] = new MatDef { color = new Color(0.85f, 0.05f, 0.05f), smoothness = 0.3f },
            ["Rim"] = new MatDef { color = new Color(0.06f, 0.06f, 0.065f), metallic = 0.9f, smoothness = 0.6f },
            ["BrakeDisc"] = new MatDef { color = new Color(0.12f, 0.11f, 0.1f), metallic = 0.3f, smoothness = 0.35f },
            ["Caliper"] = new MatDef { color = new Color(0.6f, 0.6f, 0.62f), metallic = 0.9f, smoothness = 0.65f },
            ["Helmet"] = new MatDef { shader = "Universal Render Pipeline/Complex Lit", color = new Color(0.95f, 0.85f, 0.05f), smoothness = 0.6f, clearCoat = true },
            ["Visor"] = new MatDef { color = new Color(0.01f, 0.01f, 0.015f), metallic = 0.8f, smoothness = 0.95f },
            ["RainLight"] = new MatDef { color = new Color(0.3f, 0f, 0f), emission = new Color(4f, 0.05f, 0.05f) },
            ["TCam"] = new MatDef { color = new Color(1f, 0.85f, 0f), smoothness = 0.5f },
            ["Screen"] = new MatDef { color = new Color(0f, 0.05f, 0.08f), smoothness = 0.9f, emission = new Color(0f, 0.6f, 0.9f) },
            // 其他
            ["StartLightOff"] = new MatDef { color = new Color(0.12f, 0.02f, 0.02f), smoothness = 0.8f },
            ["StartLightOn"] = new MatDef { color = new Color(1f, 0.05f, 0.03f), emission = new Color(12f, 0.4f, 0.2f) },
        };

        static Material MakeMaterial(string name, MatDef d)
        {
            EnsureDir(MatDir);
            string path = $"{MatDir}/{name}.mat";
            var shader = Shader.Find(d.shader) ?? Shader.Find("Universal Render Pipeline/Lit");
            var m = AssetDatabase.LoadAssetAtPath<Material>(path);
            if (!m)
            {
                m = new Material(shader) { name = name };
                AssetDatabase.CreateAsset(m, path);
            }
            m.shader = shader;
            m.SetColor("_BaseColor", d.color);
            m.SetFloat("_Metallic", d.metallic);
            m.SetFloat("_Smoothness", d.smoothness);
            var scale = new Vector2(d.tiling, d.tiling);
            if (d.tex != null)
            {
                var a = Tex(d.tex + "_albedo");
                var n = Tex(d.tex + "_normal");
                var k = Tex(d.tex + "_mask");
                if (a) { m.SetTexture("_BaseMap", a); m.SetTextureScale("_BaseMap", scale); }
                if (n) { m.SetTexture("_BumpMap", n); m.SetFloat("_BumpScale", d.normalScale); }
                if (k)
                {
                    m.SetTexture("_MetallicGlossMap", k);
                    m.SetTexture("_OcclusionMap", k);
                    m.SetFloat("_OcclusionStrength", 0.8f);
                }
            }
            if (d.detail != null)
            {
                m.SetTexture("_DetailAlbedoMap", Tex(d.detail + "_albedo"));
                m.SetTexture("_DetailNormalMap", Tex(d.detail + "_normal"));
                m.SetTextureScale("_DetailAlbedoMap", new Vector2(d.detailTiling, d.detailTiling));
                m.SetFloat("_DetailAlbedoMapScale", 1f);
                m.SetFloat("_DetailNormalMapScale", 0.8f);
            }
            if (d.clearCoat)
            {
                m.SetFloat("_ClearCoat", 1f);
                m.SetFloat("_ClearCoatMask", 1f);
                m.SetFloat("_ClearCoatSmoothness", 0.95f);
            }
            if (d.alphaClip)
            {
                m.SetFloat("_AlphaClip", 1f);
                m.SetFloat("_Cutoff", 0.5f);
            }
            if (d.doubleSided) m.SetFloat("_Cull", (float)CullMode.Off);
            if (d.emission.maxColorComponent > 0f)
            {
                m.SetColor("_EmissionColor", d.emission);
                m.globalIlluminationFlags = MaterialGlobalIlluminationFlags.RealtimeEmissive;
            }
            m.enableInstancing = d.instancing;
            BaseShaderGUI.SetMaterialKeywords(m, LitGUI.SetMaterialKeywords);
            CoreUtils.SetKeyword(m, "_DETAIL_MULX2", d.detail != null);
            CoreUtils.SetKeyword(m, "_EMISSION", d.emission.maxColorComponent > 0f);
            EditorUtility.SetDirty(m);
            return m;
        }

        public class Materials
        {
            public Dictionary<string, Material> byName = new Dictionary<string, Material>();
            public Material smoke, skid, sky, lightOff, lightOn;
        }

        public static Materials CreateMaterials()
        {
            var r = new Materials();
            foreach (var kv in Defs) r.byName[kv.Key] = MakeMaterial(kv.Key, kv.Value);

            // 粒子煙霧
            string smokePath = $"{MatDir}/Smoke.mat";
            var smoke = AssetDatabase.LoadAssetAtPath<Material>(smokePath);
            var pShader = Shader.Find("Universal Render Pipeline/Particles/Unlit");
            if (!smoke) { smoke = new Material(pShader); AssetDatabase.CreateAsset(smoke, smokePath); }
            smoke.shader = pShader;
            smoke.SetTexture("_BaseMap", Tex("smoke_albedo"));
            smoke.SetColor("_BaseColor", new Color(0.75f, 0.75f, 0.75f, 0.6f));
            smoke.SetFloat("_Surface", 1f);
            smoke.SetFloat("_Blend", 0f);
            BaseShaderGUI.SetMaterialKeywords(smoke, null, ParticleGUI.SetMaterialKeywords);
            EditorUtility.SetDirty(smoke);
            r.smoke = smoke;

            // 胎痕（頂點色 alpha）
            string skidPath = $"{MatDir}/Skidmark.mat";
            var skid = AssetDatabase.LoadAssetAtPath<Material>(skidPath);
            if (!skid) { skid = new Material(pShader); AssetDatabase.CreateAsset(skid, skidPath); }
            skid.shader = pShader;
            skid.SetColor("_BaseColor", new Color(0.03f, 0.03f, 0.03f, 0.85f));
            skid.SetFloat("_Surface", 1f);
            skid.SetFloat("_Blend", 0f);
            BaseShaderGUI.SetMaterialKeywords(skid, null, ParticleGUI.SetMaterialKeywords);
            EditorUtility.SetDirty(skid);
            r.skid = skid;

            // 天空
            string skyPath = $"{MatDir}/Sky.mat";
            var sky = AssetDatabase.LoadAssetAtPath<Material>(skyPath);
            var skyShader = Shader.Find("Skybox/Procedural");
            if (!sky) { sky = new Material(skyShader); AssetDatabase.CreateAsset(sky, skyPath); }
            sky.SetFloat("_SunSize", 0.035f);
            sky.SetFloat("_SunSizeConvergence", 6f);
            sky.SetFloat("_AtmosphereThickness", 0.9f);
            sky.SetColor("_SkyTint", new Color(0.45f, 0.5f, 0.6f));
            sky.SetColor("_GroundColor", new Color(0.32f, 0.33f, 0.3f));
            sky.SetFloat("_Exposure", 1.2f);
            EditorUtility.SetDirty(sky);
            r.sky = sky;

            r.lightOff = r.byName["StartLightOff"];
            r.lightOn = r.byName["StartLightOn"];

            // 把 FBX 內的材質對應到上面做好的 URP 材質
            foreach (var p in new[] { CarFbx, TrackFbx })
            {
                var mi = (ModelImporter)AssetImporter.GetAtPath(p);
                foreach (var sub in AssetDatabase.LoadAllAssetRepresentationsAtPath(p).OfType<Material>())
                {
                    string key = sub.name.Split('.')[0];
                    if (r.byName.TryGetValue(key, out var mat))
                        mi.AddRemap(new AssetImporter.SourceAssetIdentifier(typeof(Material), sub.name), mat);
                    else
                        Debug.LogWarning("[Apex] 沒有對應的材質：" + sub.name);
                }
                mi.SaveAndReimport();
            }
            AssetDatabase.SaveAssets();
            return r;
        }

        // ------------------------------------------------------------ 賽車 Prefab
        static Transform FindDeep(Transform t, string name)
        {
            if (t.name == name) return t;
            foreach (Transform c in t)
            {
                var r = FindDeep(c, name);
                if (r) return r;
            }
            return null;
        }

        static Vector3 BoundsCenter(Transform t)
        {
            var r = t.GetComponent<Renderer>();
            return r ? r.bounds.center : t.position;
        }

        public static GameObject BuildCarPrefab(Materials mats)
        {
            var fbx = AssetDatabase.LoadAssetAtPath<GameObject>(CarFbx);
            var root = new GameObject("FormulaCar");
            var model = (GameObject)Object.Instantiate(fbx);
            model.name = "Model";
            model.transform.SetParent(root.transform, false);
            string[] names = { "Wheel_FL", "Wheel_FR", "Wheel_RL", "Wheel_RR" };
            var w = names.Select(n => FindDeep(model.transform, n)).ToArray();
            if (w.Any(x => !x)) throw new Exception("FormulaCar.fbx 缺少車輪物件");

            // 自動校正軸向：車頭朝 +Z、上方 +Y（不管 FBX 匯出的軸向設定）
            Vector3 c(int i) => BoundsCenter(w[i]);
            Vector3 front = ((c(0) + c(1)) - (c(2) + c(3))).normalized;
            Vector3 right = (c(1) - c(0)).normalized;
            Vector3 up = Vector3.Cross(front, right).normalized;
            Quaternion fix = Quaternion.Inverse(Quaternion.LookRotation(front, up));
            model.transform.SetPositionAndRotation(fix * model.transform.position, fix * model.transform.rotation);
            // 原點放在前後軸中間、地面高度
            Vector3 mid = (c(0) + c(1) + c(2) + c(3)) / 4f;
            float ground = w.Min(x => x.GetComponent<Renderer>().bounds.min.y);
            model.transform.position -= new Vector3(mid.x, ground, mid.z);

            var car = root.AddComponent<CarController>();
            car.wheels = new Wheel[4];
            for (int i = 0; i < 4; i++)
            {
                Vector3 hub = c(i);
                var steer = new GameObject("Steer_" + names[i].Substring(6)).transform;
                steer.SetParent(root.transform, false);
                steer.localPosition = hub;
                var spin = new GameObject("Spin_" + names[i].Substring(6)).transform;
                spin.SetParent(steer, false);
                w[i].SetParent(spin, true);
                var caliper = FindDeep(model.transform, "Caliper_" + names[i].Substring(6));
                if (caliper) caliper.SetParent(steer, true);
                car.wheels[i] = new Wheel
                {
                    name = names[i],
                    front = i < 2,
                    left = i % 2 == 0,
                    steerPivot = steer,
                    spin = spin,
                    hubLocal = hub,
                };
            }
            car.spec.wheelRadius = (w[0].GetComponent<Renderer>().bounds.size.y) * 0.5f;

            var flap = FindDeep(model.transform, "DRS_Flap");
            if (flap)
            {
                var pivot = new GameObject("DRSPivot").transform;
                pivot.SetParent(root.transform, false);
                pivot.position = flap.position;
                flap.SetParent(pivot, true);
                car.drsFlap = pivot;
            }
            var sw = FindDeep(model.transform, "SteeringWheel");
            if (sw)
            {
                var pivot = new GameObject("SteeringPivot").transform;
                pivot.SetParent(root.transform, false);
                pivot.position = BoundsCenter(sw);
                sw.SetParent(pivot, true);
                car.steeringWheel = pivot;
            }

            // 碰撞體：車身外框，底部抬高避免和地面摩擦
            var body = FindDeep(model.transform, "Body");
            Bounds b = body.GetComponent<Renderer>().bounds;
            var box = root.AddComponent<BoxCollider>();
            float bottom = 0.07f;
            box.center = new Vector3(b.center.x, (bottom + b.max.y) * 0.5f, b.center.z);
            box.size = new Vector3(b.size.x * 0.92f, b.max.y - bottom, b.size.z * 0.98f);
            box.sharedMaterial = new PhysicsMaterial("CarBody")
            {
                dynamicFriction = 0.25f, staticFriction = 0.3f, bounciness = 0.1f,
                frictionCombine = PhysicsMaterialCombine.Minimum,
            };
            EnsureDir(GenDir);
            AssetDatabase.CreateAsset(box.sharedMaterial, GenDir + "/CarBody.physicMaterial");
            root.layer = 2;  // Ignore Raycast：懸吊射線不會打到車
            foreach (var r in root.GetComponentsInChildren<Renderer>())
                r.shadowCastingMode = ShadowCastingMode.On;

            var rb = root.GetComponent<Rigidbody>();
            rb.mass = car.spec.mass;

            var audio = root.AddComponent<EngineAudio>();
            AudioClip A(string n) => AssetDatabase.LoadAssetAtPath<AudioClip>($"Assets/Audio/{n}.wav");
            audio.onLoad = new[] { A("engine_on_low"), A("engine_on_mid"), A("engine_on_high") };
            audio.offLoad = new[] { A("engine_off_low"), A("engine_off_mid"), A("engine_off_high") };
            audio.tyreSqueal = A("tyre_squeal");
            audio.wind = A("wind");
            audio.shift = A("shift");
            var fx = root.AddComponent<TireEffects>();
            fx.smokeMaterial = mats.smoke;

            EnsureDir("Assets/Prefabs");
            var prefab = PrefabUtility.SaveAsPrefabAsset(root, PrefabPath);
            Object.DestroyImmediate(root);
            return prefab;
        }

        // ------------------------------------------------------------ 場景
        static TrackSurface.Kind? SurfaceFor(string name)
        {
            if (name.StartsWith("Road") || name.StartsWith("StartLine") || name.StartsWith("GridBox")) return TrackSurface.Kind.Asphalt;
            if (name.StartsWith("Kerb")) return TrackSurface.Kind.Kerb;
            if (name.StartsWith("Apron")) return TrackSurface.Kind.Apron;
            if (name.StartsWith("Grass") || name.StartsWith("Terrain")) return TrackSurface.Kind.Grass;
            if (name.StartsWith("Gravel")) return TrackSurface.Kind.Gravel;
            if (name.StartsWith("Wall") || name.StartsWith("TyreWall")) return TrackSurface.Kind.Wall;
            return null;
        }

        public static void BuildScene(GameObject carPrefab, Materials mats)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

            // 賽道
            var trackFbx = AssetDatabase.LoadAssetAtPath<GameObject>(TrackFbx);
            var track = (GameObject)Object.Instantiate(trackFbx);
            track.name = "Track";
            var info = track.AddComponent<TrackInfo>();
            info.trackJson = AssetDatabase.LoadAssetAtPath<TextAsset>("Assets/Resources/track.json");
            Transform M(string n) => FindDeep(track.transform, n);
            Vector3 o = M("Marker_O").position;
            info.origin = o;
            info.axisX = (M("Marker_X").position - o) / 100f;
            info.axisY = (M("Marker_Y").position - o) / 100f;
            info.axisZ = (M("Marker_Z").position - o) / 100f;
            foreach (var n in new[] { "Marker_O", "Marker_X", "Marker_Y", "Marker_Z" }) Object.DestroyImmediate(M(n).gameObject);

            foreach (var mf in track.GetComponentsInChildren<MeshFilter>(true))
            {
                var go = mf.gameObject;
                var kind = SurfaceFor(go.name);
                GameObjectUtility.SetStaticEditorFlags(go, StaticEditorFlags.BatchingStatic | StaticEditorFlags.OccluderStatic
                                                          | StaticEditorFlags.OccludeeStatic | StaticEditorFlags.ReflectionProbeStatic);
                var mr = go.GetComponent<MeshRenderer>();
                if (go.name.StartsWith("Road") || go.name.StartsWith("Kerb") || go.name.StartsWith("Apron") || go.name.StartsWith("Grid")
                    || go.name.StartsWith("Start") || go.name.StartsWith("Grass") || go.name.StartsWith("Gravel") || go.name.StartsWith("Terrain"))
                    mr.shadowCastingMode = ShadowCastingMode.Off;  // 平面不需要投影，省效能
                if (kind == null) continue;
                var mc = go.AddComponent<MeshCollider>();
                mc.sharedMesh = mf.sharedMesh;
                go.AddComponent<TrackSurface>().Configure(kind.Value);
            }

            // 樹木：合併成區塊網格（減少 draw call）
            var tree = M("TreeTemplate");
            if (tree)
            {
                var data = TrackData.Load(info.trackJson, info.ToWorld, info.ToWorldDir);
                BuildForest(track.transform, tree.GetComponent<MeshFilter>().sharedMesh,
                    tree.GetComponent<MeshRenderer>().sharedMaterials, data, tree.rotation, tree.lossyScale);
                Object.DestroyImmediate(tree.gameObject);
            }

            // 太陽與環境光
            var sunGo = new GameObject("Sun");
            var sun = sunGo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.intensity = 2.4f;
            sun.color = new Color(1f, 0.95f, 0.88f);
            sun.shadows = LightShadows.Soft;
            sun.shadowStrength = 0.92f;
            sun.shadowBias = 0.05f;
            sun.shadowNormalBias = 0.4f;
            sunGo.transform.rotation = Quaternion.Euler(42f, -38f, 0f);
            RenderSettings.sun = sun;
            RenderSettings.skybox = mats.sky;
            RenderSettings.ambientMode = AmbientMode.Skybox;
            RenderSettings.ambientIntensity = 1.05f;
            RenderSettings.defaultReflectionMode = DefaultReflectionMode.Skybox;
            RenderSettings.reflectionIntensity = 1f;
            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.Linear;
            RenderSettings.fogStartDistance = 350f;
            RenderSettings.fogEndDistance = 4500f;
            RenderSettings.fogColor = new Color(0.68f, 0.75f, 0.84f);

            // 後製（ACES 色調、Bloom、色彩、暗角、動態模糊）
            string profilePath = SettingsDir + "/PostProcess.asset";
            var profile = AssetDatabase.LoadAssetAtPath<VolumeProfile>(profilePath);
            if (profile) AssetDatabase.DeleteAsset(profilePath);
            profile = ScriptableObject.CreateInstance<VolumeProfile>();
            AssetDatabase.CreateAsset(profile, profilePath);
            var tone = profile.Add<Tonemapping>(true);
            tone.mode.Override(TonemappingMode.ACES);
            var bloom = profile.Add<Bloom>(true);
            bloom.threshold.Override(1.05f);
            bloom.intensity.Override(0.35f);
            bloom.scatter.Override(0.65f);
            var color = profile.Add<ColorAdjustments>(true);
            color.postExposure.Override(0.35f);
            color.contrast.Override(14f);
            color.saturation.Override(6f);
            var wb = profile.Add<WhiteBalance>(true);
            wb.temperature.Override(4f);
            var vig = profile.Add<Vignette>(true);
            vig.intensity.Override(0.22f);
            vig.smoothness.Override(0.45f);
            var mb = profile.Add<MotionBlur>(true);
            mb.intensity.Override(0.18f);
            mb.quality.Override(MotionBlurQuality.Low);
            foreach (var comp in profile.components) AssetDatabase.AddObjectToAsset(comp, profile);
            EditorUtility.SetDirty(profile);
            var volGo = new GameObject("PostProcess");
            var vol = volGo.AddComponent<Volume>();
            vol.isGlobal = true;
            vol.sharedProfile = profile;

            // 攝影機
            var camGo = new GameObject("Main Camera") { tag = "MainCamera" };
            var cam = camGo.AddComponent<Camera>();
            cam.allowHDR = true;
            cam.allowMSAA = true;
            camGo.AddComponent<AudioListener>();
            var camData = camGo.AddComponent<UniversalAdditionalCameraData>();
            camData.renderPostProcessing = true;
            camData.antialiasing = AntialiasingMode.SubpixelMorphologicalAntiAliasing;
            var rig = camGo.AddComponent<CameraRig>();
            var data2 = TrackData.Load(info.trackJson, info.ToWorld, info.ToWorldDir);
            camGo.transform.SetPositionAndRotation(data2.gridPositions[0] + Vector3.up * 3f - data2.gridRotations[0] * Vector3.forward * 8f,
                data2.gridRotations[0]);

            // 胎痕
            var skidGo = new GameObject("Skidmarks");
            skidGo.AddComponent<MeshFilter>();
            var skidR = skidGo.AddComponent<MeshRenderer>();
            skidR.sharedMaterial = mats.skid;
            skidR.shadowCastingMode = ShadowCastingMode.Off;
            skidGo.AddComponent<Skidmarks>();

            // 比賽管理 + 介面
            var gm = new GameObject("RaceManager");
            var rm = gm.AddComponent<RaceManager>();
            rm.carPrefab = carPrefab;
            rm.startLightOff = mats.lightOff;
            rm.startLightOn = mats.lightOn;
            rm.cameraRig = rig;
            gm.AddComponent<GameUI>();

            // 只烘焙環境光（天空的環境光與反射），不烘光照貼圖
            var ls = new LightingSettings { name = "ApexLighting", bakedGI = false, realtimeGI = false };
            EnsureDir(SettingsDir);
            AssetDatabase.CreateAsset(ls, SettingsDir + "/Lighting.lighting");
            Lightmapping.lightingSettings = ls;

            EnsureDir("Assets/Scenes");
            EditorSceneManager.SaveScene(scene, ScenePath);
            try { Lightmapping.Bake(); }
            catch (Exception e) { Debug.LogWarning("[Apex] 環境光烘焙失敗（不影響遊玩）：" + e.Message); }
            EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
            AssetDatabase.SaveAssets();
        }

        static void BuildForest(Transform parent, Mesh treeMesh, Material[] treeMats, TrackData data, Quaternion baseRot, Vector3 baseScale)
        {
            EnsureDir(GenDir);
            foreach (var old in AssetDatabase.FindAssets("Forest_", new[] { GenDir }))
                AssetDatabase.DeleteAsset(AssetDatabase.GUIDToAssetPath(old));
            var forest = new GameObject("Forest").transform;
            forest.SetParent(parent, false);
            const float chunk = 500f;
            var groups = new Dictionary<Vector2Int, List<int>>();
            for (int i = 0; i < data.trees.Length; i++)
            {
                var k = new Vector2Int(Mathf.FloorToInt(data.trees[i].x / chunk), Mathf.FloorToInt(data.trees[i].z / chunk));
                if (!groups.TryGetValue(k, out var list)) groups[k] = list = new List<int>();
                list.Add(i);
            }
            int idx = 0;
            foreach (var kv in groups)
            {
                for (int sub = 0; sub < treeMesh.subMeshCount; sub++)
                {
                    var combine = new List<CombineInstance>();
                    foreach (int i in kv.Value)
                    {
                        var t = data.trees[i];
                        var m = Matrix4x4.TRS(new Vector3(t.x, t.y, t.z),
                            Quaternion.Euler(0f, data.treeYaw[i], 0f) * baseRot, baseScale * t.w);
                        combine.Add(new CombineInstance { mesh = treeMesh, subMeshIndex = sub, transform = m });
                    }
                    var mesh = new Mesh { name = $"Forest_{idx}_{sub}", indexFormat = IndexFormat.UInt32 };
                    mesh.CombineMeshes(combine.ToArray(), true, true);
                    mesh.RecalculateBounds();
                    AssetDatabase.CreateAsset(mesh, $"{GenDir}/Forest_{idx}_{sub}.asset");
                    var go = new GameObject(mesh.name);
                    go.transform.SetParent(forest, true);
                    go.AddComponent<MeshFilter>().sharedMesh = mesh;
                    var mr = go.AddComponent<MeshRenderer>();
                    mr.sharedMaterial = treeMats[Mathf.Min(sub, treeMats.Length - 1)];
                    GameObjectUtility.SetStaticEditorFlags(go, StaticEditorFlags.BatchingStatic);
                }
                idx++;
            }
        }
    }

    /// <summary>建置 WebGL（選單或 CI 用）。</summary>
    public static class ApexBuild
    {
        [MenuItem("Apex/Build WebGL", priority = 20)]
        public static void BuildWebGLMenu() => Build("Build/WebGL", false);

        /// <summary>給 GitHub Actions（game-ci/unity-builder）用：-executeMethod Apex.EditorTools.ApexBuild.CIBuild</summary>
        public static void CIBuild()
        {
            string path = "Build/WebGL";
            var args = Environment.GetCommandLineArgs();
            for (int i = 0; i < args.Length - 1; i++)
                if (args[i] == "-customBuildPath") path = args[i + 1];
            try { Build(path, true); }
            catch (Exception e)
            {
                Debug.LogError("[Apex] CI 建置發生例外：" + e);
                EditorApplication.Exit(1);
            }
        }

        static void Build(string path, bool exitOnFinish)
        {
            ApexSceneBuilder.BuildEverything();
            EditorUserBuildSettings.SwitchActiveBuildTarget(BuildTargetGroup.WebGL, BuildTarget.WebGL);
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
            {
                scenes = new[] { ApexSceneBuilder.ScenePath },
                locationPathName = path,
                target = BuildTarget.WebGL,
                options = BuildOptions.None,
            });
            var ok = report.summary.result == UnityEditor.Build.Reporting.BuildResult.Succeeded;
            Debug.Log($"[Apex] WebGL build {(ok ? "成功" : "失敗")}：{path}  ({report.summary.totalSize / 1e6:0.0} MB)");
            if (exitOnFinish) EditorApplication.Exit(ok ? 0 : 1);
        }
    }
}
