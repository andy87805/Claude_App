# 賽道資料的出處

`spielberg.json` 由 `racing/tools/fetch_spielberg.py` 從公開資料整理而成：

- **路線**：[TUMFTM racetrack-database](https://github.com/TUMFTM/racetrack-database)（慕尼黑工業大學），LGPL-3.0。該資料的中心線取自 OpenStreetMap，© OpenStreetMap contributors（ODbL）。這裡重新取樣成每 5 公尺一點；路寬沒有使用。
- **高度**：[Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)（Mapzen / Tilezen Joerd，AWS Open Data）。奧地利的部分來自 © offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich；其他來源見 [Tilezen 的出處說明](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)。

遊戲使用的路線另外經過平滑，髮夾彎放大到半徑 18 公尺、坡度限制在 12% 以內（急彎處更緩），路寬統一為 14 公尺（見 `layout_spielberg.py`）。遊戲只使用地名，與實際賽道的營運單位、賽事沒有任何關係。
