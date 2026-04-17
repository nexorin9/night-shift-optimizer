/**
 * Big Screen Display - Main Application
 * 护士夜班排班优化大屏展示
 * Auto-rotates between: Ranking, Fairness, Pareto views every 30 seconds
 */
(function () {
  'use strict';

  const API_BASE = window.location.origin;
  const ROTATION_INTERVAL_MS = 30000;

  let solutions = [];
  let satisfactionReport = null;
  let rotationTimer = null;
  let isRotating = true;
  let currentViewIndex = 0;
  const VIEWS = ['ranking', 'fairness', 'pareto'];

  // ==================== DOM Cache ====================
  const dom = {
    loading: null,
    error: null,
    errorMsg: null,
    clock: null,
    date: null,
    btnFullscreen: null,
    btnRotate: null,
    rankingCards: null,
    rankingMeta: null,
    fairnessMeta: null,
    paretoMeta: null,
    gaugeFill: null,
    gaugeValue: null,
    fairnessBars: null,
    paretoSvg: null,
    paretoLegend: null,
    navDots: null,
  };

  // ==================== Init ====================
  function init() {
    cacheDom();
    bindEvents();
    startClock();
    loadData();
    startRotation();
  }

  function cacheDom() {
    dom.loading = document.getElementById('bs-loading');
    dom.error = document.getElementById('bs-error');
    dom.errorMsg = document.getElementById('bs-error-msg');
    dom.clock = document.getElementById('clock');
    dom.date = document.getElementById('date');
    dom.btnFullscreen = document.getElementById('btn-fullscreen');
    dom.btnRotate = document.getElementById('btn-rotate');
    dom.rankingCards = document.getElementById('ranking-cards');
    dom.rankingMeta = document.getElementById('ranking-meta');
    dom.fairnessMeta = document.getElementById('fairness-meta');
    dom.paretoMeta = document.getElementById('pareto-meta');
    dom.gaugeFill = document.getElementById('gauge-fill');
    dom.gaugeValue = document.getElementById('gauge-value');
    dom.fairnessBars = document.getElementById('fairness-bars');
    dom.paretoSvg = document.getElementById('pareto-svg');
    dom.paretoLegend = document.getElementById('pareto-legend');
    dom.navDots = document.querySelectorAll('.nav-dot');
  }

  function bindEvents() {
    if (dom.btnFullscreen) {
      dom.btnFullscreen.addEventListener('click', toggleFullscreen);
    }
    if (dom.btnRotate) {
      dom.btnRotate.addEventListener('click', toggleRotation);
    }
    dom.navDots.forEach(dot => {
      dot.addEventListener('click', () => {
        goToView(dot.dataset.view);
        resetRotation();
      });
    });
  }

  // ==================== Clock ====================
  function startClock() {
    updateClock();
    setInterval(updateClock, 1000);
  }

  function updateClock() {
    const now = new Date();
    if (dom.clock) {
      dom.clock.textContent = now.toLocaleTimeString('zh-CN', { hour12: false });
    }
    if (dom.date) {
      dom.date.textContent = now.toLocaleDateString('zh-CN', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      });
    }
  }

  // ==================== Data Loading ====================
  async function loadData() {
    showLoading();
    try {
      const [healthResp, solutionsResp] = await Promise.all([
        fetchJson('/api/health'),
        fetchJson('/api/solutions'),
      ]);

      if (solutionsResp && solutionsResp.solutions && solutionsResp.solutions.length > 0) {
        solutions = solutionsResp.solutions;
        hideLoading();
        renderAll();
      } else {
        showError('暂无优化数据，请先运行优化');
      }
    } catch (err) {
      showError('连接失败: ' + err.message);
    }
  }

  async function fetchJson(url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    return resp.json();
  }

  function showLoading() {
    if (dom.loading) dom.loading.classList.remove('hidden');
    if (dom.error) dom.error.classList.add('hidden');
  }

  function hideLoading() {
    if (dom.loading) dom.loading.classList.add('hidden');
  }

  function showError(msg) {
    hideLoading();
    if (dom.error) {
      dom.error.classList.remove('hidden');
      if (dom.errorMsg) dom.errorMsg.textContent = msg;
    }
  }

  // ==================== Render All Views ====================
  function renderAll() {
    renderRanking();
    renderFairness();
    renderPareto();
    updateMeta();
  }

  function updateMeta() {
    const now = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    const metaText = `更新: ${now} · 共 ${solutions.length} 个方案`;
    if (dom.rankingMeta) dom.rankingMeta.textContent = metaText;
    if (dom.fairnessMeta) dom.fairnessMeta.textContent = metaText;
    if (dom.paretoMeta) dom.paretoMeta.textContent = metaText;
  }

  // ==================== View 1: Ranking ====================
  function renderRanking() {
    if (!dom.rankingCards) return;
    dom.rankingCards.innerHTML = '';

    // Get top 5 departments by average satisfaction across solutions
    const deptScores = {};
    solutions.forEach(sol => {
      Object.entries(sol.department_satisfaction || {}).forEach(([dept, score]) => {
        if (!deptScores[dept]) deptScores[dept] = [];
        deptScores[dept].push(score);
      });
    });

    const deptAvg = Object.entries(deptScores).map(([name, scores]) => ({
      name,
      score: scores.reduce((a, b) => a + b, 0) / scores.length,
    }));

    deptAvg.sort((a, b) => b.score - a.score);
    const top5 = deptAvg.slice(0, 5);
    const maxScore = top5.length > 0 ? top5[0].score : 1;

    if (top5.length === 0) {
      dom.rankingCards.innerHTML = '<p style="color:#5a8fbd;font-size:20px;padding:40px;text-align:center">暂无科室数据</p>';
      return;
    }

    top5.forEach((dept, idx) => {
      const card = document.createElement('div');
      const topClass = idx === 0 ? 'top1' : idx === 1 ? 'top2' : idx === 2 ? 'top3' : '';
      const pct = Math.min(100, (dept.score / maxScore) * 100).toFixed(1);

      card.className = `rank-card ${topClass}`;
      card.innerHTML = `
        <span class="rank-position">${idx + 1}</span>
        <span class="rank-dept-name">${dept.name}</span>
        <div class="rank-score-wrap">
          <div class="rank-score-bar-bg">
            <div class="rank-score-bar-fill" style="width: ${pct}%"></div>
          </div>
          <span class="rank-score-value">${(dept.score * 100).toFixed(1)}%</span>
        </div>
      `;
      dom.rankingCards.appendChild(card);
    });
  }

  // ==================== View 2: Fairness ====================
  function renderFairness() {
    if (!dom.gaugeFill || !dom.gaugeValue || !dom.fairnessBars) return;

    // Compute fairness (Gini coefficient) across department satisfaction
    const fairnessScores = solutions.map(s => s.fairness_score || 0);
    const avgFairness = fairnessScores.length > 0
      ? fairnessScores.reduce((a, b) => a + b, 0) / fairnessScores.length
      : 0;

    // Update gauge
    // Gauge arc length = 251 (half circle)
    const clampedFairness = Math.max(0, Math.min(1, avgFairness));
    const dashOffset = 251 * (1 - clampedFairness);
    dom.gaugeFill.style.strokeDashoffset = dashOffset;

    // Color based on fairness
    dom.gaugeFill.classList.remove('good', 'warn', 'bad');
    if (clampedFairness < 0.3) {
      dom.gaugeFill.classList.add('good');
      dom.gaugeValue.style.color = '#48bb78';
    } else if (clampedFairness < 0.6) {
      dom.gaugeFill.classList.add('warn');
      dom.gaugeValue.style.color = '#ed8936';
    } else {
      dom.gaugeFill.classList.add('bad');
      dom.gaugeValue.style.color = '#f56565';
    }
    dom.gaugeValue.textContent = avgFairness.toFixed(3);

    // Fairness bars: show per-solution fairness
    dom.fairnessBars.innerHTML = '';
    const topSolutions = solutions.slice(0, 8);
    topSolutions.forEach((sol, idx) => {
      const f = sol.fairness_score || 0;
      const barClass = f < 0.3 ? 'good' : f < 0.6 ? 'warn' : 'bad';
      const pct = Math.min(100, f * 100).toFixed(1);

      const item = document.createElement('div');
      item.className = 'fairness-bar-item';
      item.innerHTML = `
        <div class="fairness-bar-header">
          <span class="fairness-bar-label">方案 ${idx + 1}</span>
          <span class="fairness-bar-value">${f.toFixed(3)}</span>
        </div>
        <div class="fairness-bar-bg">
          <div class="fairness-bar-fill ${barClass}" style="width: ${pct}%"></div>
        </div>
      `;
      dom.fairnessBars.appendChild(item);
    });
  }

  // ==================== View 3: Pareto ====================
  function renderPareto() {
    if (!dom.paretoSvg || !dom.paretoLegend) return;

    const svg = d3.select('#pareto-svg');
    svg.selectAll('*').remove();

    if (solutions.length === 0) return;

    const W = 800, H = 420;
    const margin = { top: 20, right: 30, bottom: 50, left: 70 };
    const width = W - margin.left - margin.right;
    const height = H - margin.top - margin.bottom;

    // Compute avg satisfaction per solution
    const data = solutions.map((sol, i) => {
      const scores = Object.values(sol.department_satisfaction || {});
      const avgSat = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
      return {
        id: i + 1,
        solution_id: sol.solution_id,
        satisfaction: avgSat,
        fairness: sol.fairness_score || 0,
      };
    });

    const xExtent = d3.extent(data, d => d.satisfaction);
    const yExtent = d3.extent(data, d => d.fairness);

    const xScale = d3.scaleLinear()
      .domain([xExtent[0] * 0.95, xExtent[1] * 1.05])
      .range([0, width]);

    const yScale = d3.scaleLinear()
      .domain([yExtent[0] * 0.95, yExtent[1] * 1.05])
      .range([height, 0]);

    const rScale = d3.scaleSqrt()
      .domain([0, d3.max(data, d => d.satisfaction) || 1])
      .range([4, 20]);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    // Grid lines
    g.append('g')
      .attr('class', 'grid')
      .selectAll('line')
      .data(yScale.ticks(5))
      .enter()
      .append('line')
      .attr('x1', 0)
      .attr('x2', width)
      .attr('y1', d => yScale(d))
      .attr('y2', d => yScale(d))
      .attr('stroke', 'rgba(66,153,225,0.08)')
      .attr('stroke-width', 1);

    g.append('g')
      .attr('class', 'grid')
      .selectAll('line')
      .data(xScale.ticks(5))
      .enter()
      .append('line')
      .attr('x1', d => xScale(d))
      .attr('x2', d => xScale(d))
      .attr('y1', 0)
      .attr('y2', height)
      .attr('stroke', 'rgba(66,153,225,0.08)')
      .attr('stroke-width', 1);

    // Axes
    const xAxis = d3.axisBottom(xScale).ticks(5).tickFormat(d => (d * 100).toFixed(0) + '%');
    const yAxis = d3.axisLeft(yScale).ticks(5).tickFormat(d => d.toFixed(2));

    g.append('g')
      .attr('transform', `translate(0,${height})`)
      .call(xAxis)
      .attr('color', '#5a8fbd')
      .selectAll('text')
      .attr('font-size', '14px')
      .attr('font-family', 'JetBrains Mono, monospace');

    g.append('g')
      .call(yAxis)
      .attr('color', '#5a8fbd')
      .selectAll('text')
      .attr('font-size', '14px')
      .attr('font-family', 'JetBrains Mono, monospace');

    // Axis labels
    g.append('text')
      .attr('x', width / 2)
      .attr('y', height + 40)
      .attr('text-anchor', 'middle')
      .attr('fill', '#7aa8cc')
      .attr('font-size', '16px')
      .attr('font-family', 'JetBrains Mono, monospace')
      .text('科室平均满意度 →');

    g.append('text')
      .attr('transform', 'rotate(-90)')
      .attr('x', -height / 2)
      .attr('y', -52)
      .attr('text-anchor', 'middle')
      .attr('fill', '#7aa8cc')
      .attr('font-size', '16px')
      .attr('font-family', 'JetBrains Mono, monospace')
      .text('公平性指数 →');

    // Color scale for bubble
    const colorScale = d3.scaleSequential(d3.interpolateRdYlGn)
      .domain([xExtent[0], xExtent[1]]);

    // Tooltip div
    const tooltip = d3.select('body').selectAll('.bs-tooltip')
      .data([null])
      .join('div')
      .attr('class', 'bs-tooltip')
      .style('position', 'fixed')
      .style('background', 'rgba(20,28,48,0.95)')
      .style('border', '1px solid rgba(66,153,225,0.4)')
      .style('border-radius', '8px')
      .style('padding', '10px 14px')
      .style('font-size', '14px')
      .style('color', '#e8eef4')
      .style('pointer-events', 'none')
      .style('display', 'none')
      .style('z-index', '9999')
      .style('font-family', 'JetBrains Mono, monospace');

    // Bubbles
    g.selectAll('circle')
      .data(data)
      .enter()
      .append('circle')
      .attr('cx', d => xScale(d.satisfaction))
      .attr('cy', d => yScale(d.fairness))
      .attr('r', d => rScale(d.satisfaction))
      .attr('fill', d => colorScale(d.satisfaction))
      .attr('fill-opacity', 0.75)
      .attr('stroke', d => colorScale(d.satisfaction))
      .attr('stroke-width', 1.5)
      .attr('stroke-opacity', 0.9)
      .style('cursor', 'pointer')
      .on('mouseover', function (event, d) {
        d3.select(this).attr('fill-opacity', 1).attr('stroke-width', 2.5);
        tooltip
          .style('display', 'block')
          .html(`方案 ${d.id}<br/>满意度: ${(d.satisfaction * 100).toFixed(1)}%<br/>公平性: ${d.fairness.toFixed(3)}`);
      })
      .on('mousemove', function (event) {
        tooltip
          .style('left', (event.pageX + 14) + 'px')
          .style('top', (event.pageY - 10) + 'px');
      })
      .on('mouseout', function () {
        d3.select(this).attr('fill-opacity', 0.75).attr('stroke-width', 1.5);
        tooltip.style('display', 'none');
      });

    // Legend
    if (dom.paretoLegend) {
      dom.paretoLegend.innerHTML = `
        <span class="pareto-legend-item">
          <span class="pareto-legend-dot" style="background:#48bb78"></span>
          高满意度
        </span>
        <span class="pareto-legend-item">
          <span class="pareto-legend-dot" style="background:#ed8936"></span>
          中满意度
        </span>
        <span class="pareto-legend-item">
          <span class="pareto-legend-dot" style="background:#f56565"></span>
          低满意度
        </span>
        <span class="pareto-legend-item">
          <span style="color:#7aa8cc">●</span>
          气泡大小 = 满意度高低
        </span>
      `;
    }
  }

  // ==================== View Rotation ====================
  function startRotation() {
    isRotating = true;
    rotationTimer = setInterval(() => {
      nextView();
    }, ROTATION_INTERVAL_MS);
  }

  function nextView() {
    currentViewIndex = (currentViewIndex + 1) % VIEWS.length;
    const viewName = VIEWS[currentViewIndex];
    goToView(viewName);
  }

  function goToView(viewName) {
    // Update view sections
    document.querySelectorAll('.bs-view').forEach(v => v.classList.remove('active'));
    const targetView = document.querySelector(`[data-view="${viewName}"]`);
    if (targetView) targetView.classList.add('active');

    // Update nav dots
    dom.navDots.forEach(dot => {
      dot.classList.toggle('active', dot.dataset.view === viewName);
    });

    currentViewIndex = VIEWS.indexOf(viewName);
  }

  function resetRotation() {
    if (rotationTimer) clearInterval(rotationTimer);
    if (isRotating) startRotation();
  }

  function toggleRotation() {
    isRotating = !isRotating;
    if (rotationTimer) {
      clearInterval(rotationTimer);
      rotationTimer = null;
    }
    if (dom.btnRotate) {
      if (!isRotating) {
        dom.btnRotate.title = '恢复自动轮播';
        dom.btnRotate.style.color = '#f56565';
        dom.btnRotate.style.borderColor = 'rgba(245,101,101,0.4)';
      } else {
        dom.btnRotate.title = '停止自动轮播';
        dom.btnRotate.style.color = '';
        dom.btnRotate.style.borderColor = '';
        startRotation();
      }
    }
  }

  // ==================== Fullscreen ====================
  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => {
        console.error('全屏失败:', err);
      });
    } else {
      document.exitFullscreen();
    }
  }

  // ==================== Boot ====================
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
