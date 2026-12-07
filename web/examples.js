/* 内置示例
 * 老师验收时不会自己找文本——点一下按钮就能看到完整诊断效果。
 * 四个示例分别对应四类最常见的引言问题，全部是语言学/学术英语主题。
 */
(function (global) {
  'use strict';

  global.MLExamples = [
    {
      key: 'good',
      label: 'A 合格引言',
      expect: 'M1 / M2 / M3 齐全，比例合理',
      text: [
        'Second language writing assessment has long relied on holistic scoring, in which a single grade is assigned to an entire essay.',
        'This practice has been widely adopted because it is efficient and mirrors the way many large-scale examinations operate.',
        'Recent studies have shown that learners benefit from feedback that points to specific rhetorical features rather than to an overall score.',
        'However, little is known about how learners actually interpret and act on move-level feedback during revision.',
        'Few studies have examined whether such feedback transfers to new writing tasks.',
        'This study therefore investigates how a group of Chinese EFL undergraduates revise their research article introductions after receiving automated move-level feedback.',
        'We report the results of a ten-week classroom study and discuss implications for the design of automated writing evaluation tools.'
      ].join(' ')
    },
    {
      key: 'nom2',
      label: 'B 缺 M2',
      expect: '背景铺陈后直接跳到"本文介绍"，没有指出研究缺口',
      text: [
        'Second language writing assessment has long relied on holistic scoring, in which a single grade is assigned to an entire essay.',
        'This practice has been widely adopted because it is efficient and mirrors the way many large-scale examinations operate.',
        'Holistic scoring is also favoured because it allows teachers to evaluate a large number of essays within a limited period of time.',
        'Researchers have argued that holistic scores can reflect the overall language proficiency of a writer.',
        'In addition, previous studies have demonstrated that holistic scoring is reliable when raters are properly trained.',
        'This paper introduces an automated tool that analyses the rhetorical structure of research article introductions.',
        'The tool is built on the CARS model and provides move-level feedback to students.'
      ].join(' ')
    },
    {
      key: 'longm1',
      label: 'C M1 过长',
      expect: '近八成篇幅是教科书式背景，真正的研究空间被压缩',
      text: [
        'Academic writing is one of the most important skills that university students need to develop.',
        'In the field of English language teaching, writing has always occupied a central position in the curriculum.',
        'Writing is a complex cognitive activity that involves planning, drafting, revising and editing.',
        'Researchers have proposed various models to describe the writing process.',
        'The process approach to writing emphasises the recursive nature of writing.',
        'Genre analysis is another influential tradition in the study of academic writing.',
        'Move analysis, proposed by Swales, describes the conventional rhetorical structure of research article introductions.',
        'However, few studies have applied move analysis to the teaching of writing in Chinese universities.',
        'This study therefore explores how move analysis can be used in an undergraduate academic writing course.'
      ].join(' ')
    },
    {
      key: 'aish',
      label: 'D 句长相近',
      expect: '句长相近，命中较多模板化表达',
      text: [
        'In the rapidly evolving educational landscape, the integration of technology has become of paramount importance.',
        'It is important to note that automated writing evaluation tools have transformed the way students receive feedback.',
        'These tools delve into the intricate balance between grammatical accuracy and rhetorical structure.',
        'Moreover, they foster a sense of engagement among learners who seek to optimize their writing.',
        'It is worth noting that the landscape of writing assessment requires a multifaceted approach to learning.',
        'Ultimately, navigating the complexities of academic writing demands a holistic view of the writing process.',
        'In conclusion, it is crucial to leverage these robust frameworks to facilitate student learning.'
      ].join(' ')
    }
  ];
})(typeof window !== 'undefined' ? window : globalThis);
