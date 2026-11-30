/* CountPal Hub — landing page, stats and workflow chrome strings. */
(function (root) {
    'use strict';
    if (!root.CP_I18N || typeof root.CP_I18N.register !== 'function') {
        throw new Error('Load the shared i18n runtime before Hub i18n.');
    }
    root.CP_I18N.register({
        zh: {
            'hub.guide': '使用指南',
            'hub.navContents': '目录',
            'hub.navHome': '主页',
            'hub.navWorkflow': '工作流程',
            'hub.popularTitle': '常用工具',
            'hub.popularDesc': '把最常用的工具放在这里，打开即可开始。',
            'hub.allTitle': '全部工具',
            'hub.allDesc': '每个工具都是独立页面，任选一个即可开始。',
            'hub.workflowsTitle': '端到端工作流程',
            'hub.workflowsDesc': '每条工作流都是一条由独立工具组成的横向流程：从原始计数矩阵开始，按节点从左到右进行。点击节点可打开对应工具。',
            'hub.statsTools': '独立工具',
            'hub.statsToolsNote': '每个工具各司其职',
            'hub.statsWorkflows': '工作流',
            'hub.statsWorkflowsNote': '串联独立工具',
            'hub.statsFormats': '输入格式',
            'hub.statsFormatsNote': 'CSV / TSV',
            'hub.statsUploads': '数据上传',
            'hub.statsUploadsNote': '所有数据都留在你的浏览器中',
            'hub.workflowResult': '产出',
        },
        en: {
            'hub.guide': 'User guide',
            'hub.navContents': 'Contents',
            'hub.navHome': 'Home',
            'hub.navWorkflow': 'Workflow',
            'hub.popularTitle': 'Popular tools',
            'hub.popularDesc': 'The ones you use most, placed here first.',
            'hub.allTitle': 'All tools',
            'hub.allDesc': 'Every tool is a standalone page — pick one to start.',
            'hub.workflowsTitle': 'End-to-end workflows',
            'hub.workflowsDesc': 'Each workflow is a horizontal chain of the standalone tools: start from a raw count matrix, then walk the nodes from left to right. Click a node to open that tool.',
            'hub.statsTools': 'standalone tools',
            'hub.statsToolsNote': 'each does one job',
            'hub.statsWorkflows': 'workflows',
            'hub.statsWorkflowsNote': 'chains of standalone tools',
            'hub.statsFormats': 'input formats',
            'hub.statsFormatsNote': 'CSV / TSV',
            'hub.statsUploads': 'data uploads',
            'hub.statsUploadsNote': 'everything stays in your browser',
            'hub.workflowResult': 'Result',
        },
    });
})(window);
