# 拼装小鸡 · Build-a-Chick

> 夜色荒地上，一只小鸡被亡灵兵围住，自己会横斩、回斩、旋风斩。**点一下地图，它就走过去打。**

当前仓库是一个**垂直切片**：一个《亡灵杀手：夏侯惇》式的斜 45° 俯视割草战斗场景。进度、待办与决策见 [Agent.md](Agent.md)。

## 运行 / Run

```bash
npm install
npm run dev        # http://localhost:5174
npm run build      # 类型检查 + 构建到 dist/
npm test           # 核心逻辑单测
npm run typecheck  # 只做类型检查
```

## 操作

| 操作 | 键位 |
|---|---|
| 移动 | **点击 / 触摸地图**走到该点（随时打断攻击），按住拖动可持续转向；也可 `W A S D` / 方向键 |
| 后空翻 | 交战中往**身后**点一下 |
| 冲刺闪避 | 短时间内**同方向连点两下** |
| 暂停 / 继续 | `P` 或 `Esc` |
| 重开 | `R` |
| 性能面板 | `F3` |

攻击全自动：贴身打四段连招 **左翼扇 → 右翼扇 → 尾横扫 → 回旋尾扫**（最后一段把亡灵兵挑飞）；站着不动且敌人在 2~9 米时，翅膀会**射出羽毛**。清空三波亡灵兵（5 → 6 → 8 只）即胜利，HP 归零失败。

## 目录

```
src/core/arena.ts          战场核心模拟（30Hz 确定性）：移动、连招、羽毛弹、闪避、敌人 AI、波次
src/core/creature|layout|stats|synergies.ts   零件装配逻辑（供模型渲染预设配装）
src/data/parts.ts          36 件零件表
src/render3d/arena-scene.ts   俯视相机、夜色战场、攻击关键姿态、模型同步、打击特效
src/render3d/undead.ts        亡灵兵（骷髅武士）模型
src/render3d/chick|geometry|materials|parts.ts   小鸡与零件的程序化模型
src/ui/arena-screen.ts     输入、HUD、飘字、遮罩
src/ui/app.ts              主循环
tests/arena.spec.ts        核心单测
```

## 历史

横版推图、远征、排位、图鉴、经济、装配车间等旧流程已于 2026-11-30 整体移除，快照在分支 `backup/pre-arena-20261130`，策划文档仍在 `docs/`。接手先读 [Agent.md](Agent.md)。
