using UnityEngine;

namespace Apex
{
    /// <summary>玩家設定（存在 PlayerPrefs，瀏覽器版會存在 IndexedDB）。</summary>
    public class GameSettings
    {
        public bool timeTrial;
        public int laps = 5;
        public int aiCount = 9;
        public float aiSkill = 0.95f;
        public bool tc = true, abs = true, autoGears = true, steerAssist = true;
        public int quality = 1;          // 0 低、1 中、2 高
        public float volume = 0.8f;
        public int playerTeam;
        public int cameraMode;

        public static GameSettings Load()
        {
            return new GameSettings
            {
                timeTrial = PlayerPrefs.GetInt("tt", 0) == 1,
                laps = PlayerPrefs.GetInt("laps", 5),
                aiCount = PlayerPrefs.GetInt("ai", 9),
                aiSkill = PlayerPrefs.GetFloat("skill", 0.95f),
                tc = PlayerPrefs.GetInt("tc", 1) == 1,
                abs = PlayerPrefs.GetInt("abs", 1) == 1,
                autoGears = PlayerPrefs.GetInt("auto", 1) == 1,
                steerAssist = PlayerPrefs.GetInt("steer", 1) == 1,
                quality = PlayerPrefs.GetInt("quality", 1),
                volume = PlayerPrefs.GetFloat("vol", 0.8f),
                playerTeam = PlayerPrefs.GetInt("team", 0),
                cameraMode = PlayerPrefs.GetInt("cam", 0),
            };
        }

        public void Save()
        {
            PlayerPrefs.SetInt("tt", timeTrial ? 1 : 0);
            PlayerPrefs.SetInt("laps", laps);
            PlayerPrefs.SetInt("ai", aiCount);
            PlayerPrefs.SetFloat("skill", aiSkill);
            PlayerPrefs.SetInt("tc", tc ? 1 : 0);
            PlayerPrefs.SetInt("abs", abs ? 1 : 0);
            PlayerPrefs.SetInt("auto", autoGears ? 1 : 0);
            PlayerPrefs.SetInt("steer", steerAssist ? 1 : 0);
            PlayerPrefs.SetInt("quality", quality);
            PlayerPrefs.SetFloat("vol", volume);
            PlayerPrefs.SetInt("team", playerTeam);
            PlayerPrefs.SetInt("cam", cameraMode);
            PlayerPrefs.Save();
        }
    }
}
