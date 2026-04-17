/**
 * Web 前端 API 集成
 * 负责与 Express API 服务器通信，加载和展示排班优化数据
 */
(function () {
  'use strict';

  // ==================== 全局状态 ====================
  const API_BASE = window.location.origin;
  const REFRESH_INTERVAL = 30000; // 30 秒自动刷新

  let solutions = [];
  let satisfactionReport = null;
  let selectedSolutionId = null;
  let paretoChart = null;
  let radarChart = null;
  let rankingTable = null;
  let refreshTimer = null;

  // ==================== DOM 元素缓存 ====================
  const elements = {
    loadingOverlay: null,
    errorToast: null,
    errorMessage: null,
    errorClose: null,
    statusDot: null,
    statusText: null,
    lastUpdated: null,
    solutionCount: null,
    solutionSelector: null,
    deptFilters: null,
    chartTabs: null,
    quickStats: null,
    statTotalSolutions: null,
    statAvgSatisfaction: null,
    statFairness: null,
    btnExportCsv: null,
    btnExportPng: null,
    btnRefresh: null,
    rankingSearch: null,
    rankingSort: null,
    btnRankingCsv: null,
    rankingTabs: null,
  };

  // ==================== 初始化 ====================
  function init() {
    cacheElements();
    bindEvents();
    initCharts();
    loadInitialData();
    startAutoRefresh();
  }

  function cacheElements() {
    elements.loadingOverlay = document.getElementById('loading-overlay');
    elements.errorToast = document.getElementById('error-toast');
    elements.errorMessage = document.getElementById('error-message');
    elements.errorClose = document.getElementById('error-close');
    elements.statusDot = document.getElementById('status-dot');
    elements.statusText = document.getElementById('status-text');
    elements.lastUpdated = document.getElementById('last-updated');
    elements.solutionCount = document.getElementById('solution-count');
    elements.solutionSelector = document.getElementById('solution-selector');
    elements.deptFilters = document.getElementById('dept-filters');
    elements.chartTabs = document.getElementById('chart-tabs');
    elements.quickStats = document.getElementById('quick-stats');
    elements.statTotalSolutions = document.getElementById('stat-total-solutions');
    elements.statAvgSatisfaction = document.getElementById('stat-avg-satisfaction');
    elements.statFairness = document.getElementById('stat-fairness');
    elements.btnExportCsv = document.getElementById('btn-export-csv');
    elements.btnExportPng = document.getElementById('btn-export-png');
    elements.btnRefresh = document.getElementById('btn-refresh');
    elements.rankingSearch = document.getElementById('ranking-search');
    elements.rankingSort = document.getElementById('ranking-sort');
    elements.btnRankingCsv = document.getElementById('btn-ranking-csv');
    elements.rankingTabs = document.querySelectorAll('.ranking-tab');
  }

  function bindEvents() {
    // 刷新按钮
    if (elements.btnRefresh) {
      elements.btnRefresh.addEventListener('click', () => {
        loadInitialData();
      });
    }

    // 错误提示关闭
    if (elements.errorClose) {
      elements.errorClose.addEventListener('click', hideError);
    }

    // 方案选择器
    if (elements.solutionSelector) {
      elements.solutionSelector.addEventListener('change', onSolutionSelect);
    }

    // 科室筛选器
    const filterAll = document.getElementById('filter-all');
    if (filterAll) {
      filterAll.addEventListener('change', onFilterAllChange);
    }

    // 图表 Tab 切换
    if (elements.chartTabs) {
      elements.chartTabs.addEventListener('click', onChartTabClick);
    }

    // 排名搜索
    if (elements.rankingSearch) {
      elements.rankingSearch.addEventListener('input', onRankingSearch);
    }

    // 排名排序
    if (elements.rankingSort) {
      elements.rankingSort.addEventListener('change', onRankingSortChange);
    }

    // 排名 Tab 切换
    elements.rankingTabs.forEach(tab => {
      tab.addEventListener('click', onRankingTabClick);
    });

    // 帕累托方案选中事件
    window.addEventListener('pareto-solution-selected', onParetoSolutionSelected);

    // 全屏按钮
    const btnFullscreen = document.getElementById('btn-fullscreen');
    if (btnFullscreen) {
      btnFullscreen.addEventListener('click', toggleFullscreen);
    }

    // 深色模式切换监听
    if (window.matchMedia) {
      window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', onThemeChange);
    }

    // 详情面板关闭按钮
    const btnCloseDetail = document.getElementById('btn-close-detail');
    if (btnCloseDetail) {
      btnCloseDetail.addEventListener('click', hideDetailPanel);
    }
  }

  function initCharts() {
    // 初始化帕累托图
    if (window.ParetoChart) {
      paretoChart = new ParetoChart();
    }

    // 初始化雷达图
    if (window.RadarChart) {
      radarChart = new RadarChart();
    }

    // 初始化排名表
    if (window.RankingTable) {
      rankingTable = new RankingTable();
    }
  }

  // ==================== 数据加载 ====================
  function loadInitialData() {
    showLoading();
    updateStatus('connecting', '正在连接...');

    Promise.all([
      fetchHealth(),
      fetchSolutions(),
    ]).then(([health, solutionsResp]) => {
      if (health.status === 'healthy' || health.python_api === 'connected') {
        updateStatus('connected', '已连接');
      } else {
        updateStatus('warning', '部分服务异常');
      }
      hideLoading();

      if (solutionsResp && solutionsResp.solutions) {
        solutions = solutionsResp.solutions;
        updateSolutionSelector();
        updateQuickStats();
        renderCharts();
        enableExportButtons();
      }
    }).catch(err => {
      console.error('加载初始数据失败:', err);
      updateStatus('error', '连接失败');
      hideLoading();
      showError('无法连接到服务器: ' + err.message);
    });
  }

  /**
   * 获取健康检查状态
   */
  async function fetchHealth() {
    const response = await fetch(`${API_BASE}/api/health`);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.json();
  }

  /**
   * 获取帕累托解列表
   */
  async function fetchSolutions() {
    const response = await fetch(`${API_BASE}/api/solutions`);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return response.json();
  }

  /**
   * 获取满意度报告
   */
  async function fetchSatisfaction(selectedId) {
    if (!solutions || solutions.length === 0) {
      return null;
    }

    try {
      const response = await fetch(`${API_BASE}/api/satisfaction`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          departments: [], // 服务端可从 solutions 中推断
          nurses: [],
          solutions: solutions,
          selected_solution_id: selectedId || (solutions[0]?.solution_id || null),
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      return response.json();
    } catch (err) {
      console.error('获取满意度报告失败:', err);
      return null;
    }
  }

  /**
   * 运行优化（通过 API）
   */
  async function runOptimization() {
    showLoading();
    try {
      const response = await fetch(`${API_BASE}/api/optimize`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          use_mock_data: true, // 使用模拟数据进行优化
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const result = await response.json();
      if (result.success && result.solutions) {
        solutions = result.solutions;
        updateSolutionSelector();
        updateQuickStats();
        renderCharts();
        enableExportButtons();
        updateLastUpdated();
      } else {
        showError(result.message || '优化失败');
      }
    } catch (err) {
      showError('优化请求失败: ' + err.message);
    } finally {
      hideLoading();
    }
  }

  // ==================== UI 更新 ====================
  function updateStatus(status, text) {
    if (!elements.statusDot || !elements.statusText) return;

    elements.statusDot.className = 'status-dot';

    switch (status) {
      case 'connected':
        elements.statusDot.classList.add('status-connected');
        break;
      case 'connecting':
        elements.statusDot.classList.add('status-connecting');
        break;
      case 'warning':
        elements.statusDot.classList.add('status-warning');
        break;
      case 'error':
        elements.statusDot.classList.add('status-error');
        break;
    }

    elements.statusText.textContent = text;
  }

  function updateLastUpdated() {
    if (!elements.lastUpdated) return;
    const now = new Date();
    elements.lastUpdated.textContent = `更新: ${now.toLocaleTimeString('zh-CN')}`;
  }

  function updateSolutionSelector() {
    if (!elements.solutionSelector) return;

    elements.solutionSelector.innerHTML = '';

    if (solutions.length === 0) {
      elements.solutionSelector.innerHTML = '<option value="">— 请先运行优化 —</option>';
      return;
    }

    elements.solutionSelector.innerHTML = '<option value="">— 选择方案 —</option>';
    solutions.forEach((sol, idx) => {
      const option = document.createElement('option');
      option.value = sol.solution_id;
      option.textContent = `方案 ${idx + 1} (满意度: ${getAvgSatisfaction(sol).toFixed(2)})`;
      elements.solutionSelector.appendChild(option);
    });

    if (selectedSolutionId) {
      elements.solutionSelector.value = selectedSolutionId;
    }
  }

  function updateQuickStats() {
    if (!elements.quickStats) return;

    if (solutions.length === 0) {
      elements.statTotalSolutions.textContent = '—';
      elements.statAvgSatisfaction.textContent = '—';
      elements.statFairness.textContent = '—';
      return;
    }

    elements.statTotalSolutions.textContent = solutions.length.toString();

    // 计算平均满意度
    const avgSat = solutions.reduce((sum, s) => sum + getAvgSatisfaction(s), 0) / solutions.length;
    elements.statAvgSatisfaction.textContent = (avgSat * 100).toFixed(1) + '%';

    // 计算平均公平性
    const avgFairness = solutions.reduce((sum, s) => sum + (s.fairness_score || 0), 0) / solutions.length;
    elements.statFairness.textContent = avgFairness.toFixed(3);
  }

  function getAvgSatisfaction(solution) {
    const scores = Object.values(solution.department_satisfaction || {});
    if (scores.length === 0) return 0;
    return scores.reduce((a, b) => a + b, 0) / scores.length;
  }

  function updateDeptFilters() {
    if (!elements.deptFilters) return;

    // 保留"全部科室"选项
    const allCheckbox = document.getElementById('filter-all');
    elements.deptFilters.innerHTML = '';

    if (allCheckbox) {
      elements.deptFilters.appendChild(allCheckbox.parentElement.cloneNode(true));
    }

    // 添加各科室选项
    const depts = new Set();
    solutions.forEach(sol => {
      Object.keys(sol.assignments || {}).forEach(dept => depts.add(dept));
    });

    depts.forEach(dept => {
      const label = document.createElement('label');
      label.className = 'checkbox-item';
      label.innerHTML = `
        <input type="checkbox" value="${dept}" checked />
        <span>${dept}</span>
      `;
      label.querySelector('input').addEventListener('change', onDeptFilterChange);
      elements.deptFilters.appendChild(label);
    });
  }

  // ==================== 图表渲染 ====================
  function renderCharts() {
    if (!solutions || solutions.length === 0) {
      if (paretoChart) paretoChart.render([]);
      if (radarChart) radarChart.render([]);
      if (rankingTable) rankingTable.render({ departments: [], nurses: [] });
      return;
    }

    // 更新科室筛选器
    updateDeptFilters();

    // 渲染帕累托图
    if (paretoChart) {
      paretoChart.render(solutions);
    }

    // 渲染雷达图（使用当前选中方案）
    if (radarChart) {
      const selectedSolution = selectedSolutionId
        ? solutions.find(s => s.solution_id === selectedSolutionId)
        : solutions[0];
      if (selectedSolution) {
        radarChart.render(selectedSolution);
      }
    }

    // 渲染排名表
    if (rankingTable) {
      loadRankingTable();
    }
  }

  async function loadRankingTable() {
    if (!rankingTable) return;

    const selectedId = selectedSolutionId || (solutions[0]?.solution_id || null);

    // 获取满意度报告
    const report = await fetchSatisfaction(selectedId);

    if (report) {
      satisfactionReport = report;
      rankingTable.render({
        departments: Object.entries(report.department_scores || {}).map(([name, score]) => ({ name, score })),
        nurses: Object.entries(report.nurse_scores || {}).map(([name, score]) => ({ name, score })),
      });
    } else {
      // 使用解决方案数据构建排名
      const deptData = [];
      const nurseData = {};

      solutions.forEach(sol => {
        Object.entries(sol.department_satisfaction || {}).forEach(([dept, score]) => {
          const existing = deptData.find(d => d.name === dept);
          if (existing) {
            existing.score = Math.max(existing.score, score);
          } else {
            deptData.push({ name: dept, score });
          }
        });

        Object.entries(sol.assignments || {}).forEach(([dept, nurses]) => {
          nurses.forEach(nurseId => {
            if (!nurseData[nurseId]) {
              nurseData[nurseId] = 0;
            }
            nurseData[nurseId]++;
          });
        });
      });

      rankingTable.render({
        departments: deptData.sort((a, b) => b.score - a.score),
        nurses: Object.entries(nurseData).map(([name, count]) => ({ name, score: count })).sort((a, b) => b.score - a.score),
      });

      if (elements.btnRankingCsv) {
        elements.btnRankingCsv.disabled = false;
      }
    }
  }

  // ==================== 事件处理 ====================
  function onSolutionSelect(event) {
    const solutionId = event.target.value;
    selectedSolutionId = solutionId || null;

    if (paretoChart && solutionId) {
      paretoChart.selectSolution(solutionId);
    }

    if (radarChart) {
      const solution = solutions.find(s => s.solution_id === solutionId);
      if (solution) {
        radarChart.render(solution);
      }
    }

    // 重新加载排名表
    loadRankingTable();
  }

  function onParetoSolutionSelected(event) {
    const solution = event.detail.solution;

    if (!solution) {
      selectedSolutionId = null;
      if (elements.solutionSelector) {
        elements.solutionSelector.value = '';
      }
      hideDetailPanel();
      return;
    }

    selectedSolutionId = solution.solution_id;

    if (elements.solutionSelector) {
      elements.solutionSelector.value = solution.solution_id;
    }

    // 显示方案详情
    showDetailPanel(solution);

    // 更新雷达图
    if (radarChart) {
      radarChart.render(solution);
    }

    // 重新加载排名表
    loadRankingTable();
  }

  function onFilterAllChange(event) {
    const checked = event.target.checked;
    const checkboxes = elements.deptFilters.querySelectorAll('input[type="checkbox"]:not(#filter-all)');
    checkboxes.forEach(cb => {
      cb.checked = checked;
    });
    // TODO: 实现实际筛选逻辑
  }

  function onDeptFilterChange() {
    const allCheckbox = document.getElementById('filter-all');
    const checkboxes = elements.deptFilters.querySelectorAll('input[type="checkbox"]:not(#filter-all)');
    const allChecked = Array.from(checkboxes).every(cb => cb.checked);
    if (allCheckbox) {
      allCheckbox.checked = allChecked;
    }
    // TODO: 实现实际筛选逻辑
  }

  function onChartTabClick(event) {
    const tab = event.target.closest('.nav-tab');
    if (!tab) return;

    const chartType = tab.dataset.chart;

    // 更新 Tab 状态
    document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');

    // 切换面板
    document.querySelectorAll('.chart-panel').forEach(p => p.classList.remove('active'));
    const panel = document.getElementById(`panel-${chartType}`);
    if (panel) {
      panel.classList.add('active');
    }
  }

  function onRankingSearch(event) {
    if (rankingTable) {
      rankingTable.filter(event.target.value);
    }
  }

  function onRankingSortChange(event) {
    if (rankingTable) {
      rankingTable.sort(event.target.value);
    }
  }

  function onRankingTabClick(event) {
    const tab = event.target.closest('.ranking-tab');
    if (!tab) return;

    const tabType = tab.dataset.tab;

    // 更新 Tab 状态
    elements.rankingTabs.forEach(t => t.classList.remove('active'));
    tab.classList.add('active');

    // 通知排名表切换
    if (rankingTable) {
      rankingTable.switchTab(tabType);
    }
  }

  function onThemeChange() {
    // 重新渲染图表以应用新主题
    renderCharts();
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.error('全屏失败:', err);
      });
    } else {
      document.exitFullscreen();
    }
  }

  // ==================== Loading & Error ====================
  function showLoading() {
    if (elements.loadingOverlay) {
      elements.loadingOverlay.classList.remove('hidden');
    }
  }

  function hideLoading() {
    if (elements.loadingOverlay) {
      elements.loadingOverlay.classList.add('hidden');
    }
  }

  function showError(message) {
    if (!elements.errorToast || !elements.errorMessage) return;

    elements.errorMessage.textContent = message;
    elements.errorToast.classList.remove('hidden');

    // 5 秒后自动关闭
    setTimeout(() => {
      hideError();
    }, 5000);
  }

  function hideError() {
    if (elements.errorToast) {
      elements.errorToast.classList.add('hidden');
    }
  }

  // ==================== 详情面板 ====================
  function showDetailPanel(solution) {
    const detailPanel = document.getElementById('panel-detail');
    const detailContent = document.getElementById('detail-content');
    if (!detailPanel || !detailContent) return;

    const avgSat = getAvgSatisfaction(solution);
    const totalAssignments = Object.values(solution.assignments || {}).reduce((sum, nurses) => sum + nurses.length, 0);
    const deptCount = Object.keys(solution.assignments || {}).length;

    // 构建详情内容
    let html = `
      <div class="detail-grid">
        <div class="detail-item">
          <span class="detail-label">方案ID</span>
          <span class="detail-value">${solution.solution_id}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">科室数</span>
          <span class="detail-value">${deptCount}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">分配人数</span>
          <span class="detail-value">${totalAssignments}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">平均满意度</span>
          <span class="detail-value">${(avgSat * 100).toFixed(1)}%</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">公平性指数</span>
          <span class="detail-value">${(solution.fairness_score || 0).toFixed(4)}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">总目标值</span>
          <span class="detail-value">${(solution.objectives ? solution.objectives.join(' / ') : 'N/A')}</span>
        </div>
      </div>
    `;

    // 科室满意度详情
    const deptSat = solution.department_satisfaction || {};
    if (Object.keys(deptSat).length > 0) {
      html += `<div style="margin-top:16px;"><h4 style="font-size:13px;color:var(--text-muted);margin-bottom:8px;">科室满意度详情</h4><div class="detail-grid">`;
      Object.entries(deptSat).forEach(([dept, score]) => {
        const pct = (score * 100).toFixed(1);
        const color = score >= 0.8 ? 'var(--success-color)' : score >= 0.5 ? 'var(--warning-color)' : 'var(--danger-color)';
        html += `
          <div class="detail-item">
            <span class="detail-label">${dept}</span>
            <div style="display:flex;align-items:center;gap:8px;">
              <div style="flex:1;height:6px;background:var(--bg-tertiary);border-radius:3px;overflow:hidden;">
                <div style="width:${pct}%;height:100%;background:${color};border-radius:3px;"></div>
              </div>
              <span class="detail-value" style="min-width:40px;text-align:right;">${pct}%</span>
            </div>
          </div>
        `;
      });
      html += `</div></div>`;
    }

    // 分配详情
    const assignments = solution.assignments || {};
    if (Object.keys(assignments).length > 0) {
      html += `<div style="margin-top:16px;"><h4 style="font-size:13px;color:var(--text-muted);margin-bottom:8px;">分配详情</h4><div class="detail-grid">`;
      Object.entries(assignments).forEach(([dept, nurses]) => {
        html += `
          <div class="detail-item">
            <span class="detail-label">${dept}</span>
            <span class="detail-value">${(nurses || []).join(', ') || '无'}</span>
          </div>
        `;
      });
      html += `</div></div>`;
    }

    detailContent.innerHTML = html;
    detailPanel.classList.remove('hidden');
  }

  function hideDetailPanel() {
    const detailPanel = document.getElementById('panel-detail');
    if (detailPanel) {
      detailPanel.classList.add('hidden');
    }
  }

  // ==================== 导出功能 ====================
  function enableExportButtons() {
    if (elements.btnExportCsv) {
      elements.btnExportCsv.disabled = false;
      elements.btnExportCsv.addEventListener('click', exportCsv);
    }

    if (elements.btnExportPng) {
      elements.btnExportPng.disabled = false;
      elements.btnExportPng.addEventListener('click', exportPng);
    }
  }

  function exportCsv() {
    if (!solutions || solutions.length === 0) return;

    const rows = [['方案ID', '科室', '护士数', '平均满意度', '公平性指数']];

    solutions.forEach(sol => {
      const depts = Object.keys(sol.assignments || {});
      depts.forEach(dept => {
        const nurses = sol.assignments[dept] || [];
        const sat = sol.department_satisfaction?.[dept] || 0;
        rows.push([
          sol.solution_id,
          dept,
          nurses.length.toString(),
          sat.toFixed(4),
          (sol.fairness_score || 0).toFixed(4),
        ]);
      });
    });

    const csvContent = rows.map(row => row.join(',')).join('\n');
    downloadFile(csvContent, '优化方案导出.csv', 'text/csv;charset=utf-8');
  }

  function exportPng() {
    if (typeof html2canvas !== 'undefined') {
      const mainContent = document.querySelector('.main-content');
      if (mainContent) {
        html2canvas(mainContent).then(canvas => {
          const link = document.createElement('a');
          link.download = '排班优化报告.png';
          link.href = canvas.toDataURL('image/png');
          link.click();
        }).catch(err => {
          console.error('导出 PNG 失败:', err);
          showError('导出 PNG 失败');
        });
      }
    } else {
      showError('html2canvas 未加载，请刷新页面后重试');
    }
  }

  function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  // ==================== 自动刷新 ====================
  function startAutoRefresh() {
    if (refreshTimer) {
      clearInterval(refreshTimer);
    }
    refreshTimer = setInterval(() => {
      loadInitialData();
    }, REFRESH_INTERVAL);
  }

  function stopAutoRefresh() {
    if (refreshTimer) {
      clearInterval(refreshTimer);
      refreshTimer = null;
    }
  }

  // ==================== 启动 ====================
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // 页面卸载时清理
  window.addEventListener('beforeunload', () => {
    stopAutoRefresh();
  });

  // 导出全局函数供外部调用
  window.AppAPI = {
    refresh: loadInitialData,
    runOptimization,
    getSolutions: () => solutions,
    getSelectedSolution: () => solutions.find(s => s.solution_id === selectedSolutionId),
    exportCsv,
    exportPng,
  };
})();
