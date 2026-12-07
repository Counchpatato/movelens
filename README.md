# MoveLens 学术英语引言语步体检器

MoveLens 面向需要修改英文学术论文引言的学生。网页根据 Swales 的 CARS 框架为每句标注可能的语步，并提示检查背景、研究缺口和研究目的。结果页也提供元话语词表统计和写作节奏提示。

## 运行网页

保留整个 `web/` 文件夹，双击打开 `web/index.html`。选择一个示例，或粘贴自己的英文引言并点击「开始体检」。计算在浏览器本地完成。

## 重新训练

建议使用 Python 3.12。训练依赖 NumPy、scikit-learn，运行核对脚本还需要 Node.js 18 或以上版本。以下命令从项目根目录运行。

```sh
python -m pip install numpy==1.26.4 scikit-learn==1.5.1
python train/train_move_clf.py
python train/validate_js_vs_py.py
node train/check_web.js
```

上述流程直接读取仓库中的 `data/corpus.json`，输出 `web/model.js`、`web/model.json` 和 `train/metrics.json`。本项目在 Python 3.12.7、NumPy 1.26.4、scikit-learn 1.5.1 上复现了报告指标。

如需从原始 XML 生成语料，请在 [CaRS-50 V1 官方页面](https://data.mendeley.com/datasets/kwr9s5c4nk/1)选择 **Download All**。将以下命令中的 ZIP 文件名替换为实际下载路径，再运行上面的训练命令。

```sh
python data/fetch_cars50.py "CaRS-50.zip"
python data/build_corpus.py
```

## 方法与结果

主模型使用词和双词组合的 TF-IDF 特征，以及位置、句长、引用、标记词等九项结构特征。辅助模型省略 TF-IDF，保留预设标记词。两者均为逻辑回归，共用同一语料。网页用主模型生成语步计数，模型不一致或主模型分数低于 50% 时标为「需人工确认」。

| 模型 | 准确率 | macro-F1 | M2 精确率 | M2 召回率 |
| --- | ---: | ---: | ---: | ---: |
| TF-IDF 和结构特征 | 82.27% | 0.726 | 0.544 | 0.486 |
| 结构特征 | 74.71% | 0.673 | 0.366 | 0.614 |
| TF-IDF | 79.65% | 0.670 | 0.628 | 0.350 |
| 全部预测为 M1 | 67.00% | 0.267 | 0 | 0 |

以上为 CaRS-50 上的五折分组交叉验证结果，同一篇引言的句子位于同一折。主模型用同一组交叉验证结果选参和报告成绩，指标反映本数据上的开发评估。语料为 50 篇生物学引言，英语教学和其他人文社科文本上的效果仍待独立验证。主模型识别出 140 个 M2 中的 68 个，判断研究缺口时应结合原文复核。

Step 级试验在剔除只有一句的 3d 后涉及 10 类，macro-F1 为 0.315。网页的 Step 说明来自规则匹配，完整评估明细见 `train/metrics.json`。实现一致性测试在人工切分的 1,297 句上核对九项特征及两个模型的分类标签。分句和实时分析入口另有回归检查。

元话语按 Hyland 的类别统计词表命中，词项的实际功能取决于语境。写作节奏页显示句长变异度、前三词相同的句对比例和模板化表达种类。各项用于写作自查。

## 文件

| 路径 | 内容 |
| --- | --- |
| `web/index.html`、`style.css`、`app.js` | 网页界面、交互和结果展示 |
| `web/engine.js`、`lexicons.js`、`examples.js` | 分句和推理、词表、演示文本 |
| `web/model.js`、`model.json` | 网页推理权重和代码校验用的 JSON 权重 |
| `data/` | CaRS-50 结构化语料、官方原始 ZIP 导入及语料构建 |
| `train/` | 训练、评估指标及验证脚本 |

## 数据和参考文献

- Lam, C., & Nnamoko, N. (2025). *CaRS-50 Dataset: Annotated corpus of rhetorical Moves and Steps in 50 article introductions* (V1). Mendeley Data. 本项目将原始 XML 转换为结构化 JSON，衍生语料遵循 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。[数据集](https://doi.org/10.17632/kwr9s5c4nk.1)
- Omotola, O., Nnamoko, N., Lam, C., Korkontzelos, I., Altham, C., & Barrowclough, J. (2025). Automatic detection of the CaRS framework in scholarly writing using natural language processing. *Electronics, 14*(14), 2799. [原文](https://doi.org/10.3390/electronics14142799)
- Cotos, E., & Pendar, N. (2016). Discourse classification into rhetorical functions for AWE feedback. *CALICO Journal, 33*(1), 92–116. 论文的 72.6% 来自 Research Writing Tutor 使用的多学科语料。 [原文](https://doi.org/10.1558/cj.v33i1.27047)
- Swales, J. M. (1990). *Genre analysis*. Cambridge University Press.
- Hyland, K. (2005). *Metadiscourse: Exploring interaction in writing*. Continuum.
