/**
 * 帕累托前沿散点图
 * D3.js 实现：X轴=科室平均满意度，Y轴=公平性指数，气泡大小=总分配效率
 */
(function () {
  'use strict';

  // ==================== 工具函数 ====================

  /**
   * 计算科室平均满意度
   */
  function avgDeptSatisfaction(solution) {
    const scores = Object.values(solution.department_satisfaction || {});
    if (scores.length === 0) return 0;
    return scores.reduce((a, b) => a + b, 0) / scores.length;
  }

  /**
   * 计算总分配人数
   */
  function totalAssignments(solution) {
    return Object.values(solution.assignments || {}).reduce(
      (sum, nurses) => sum + nurses.length,
      0
    );
  }

  /**
   * 判断是否处于深色模式
   */
  function isDarkMode() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  /**
   * 获取当前主题颜色
   */
  function getColors() {
    const dark = isDarkMode();
    return {
      axis: dark ? '#5a6778' : '#a0aec0',
      grid: dark ? '#2d3a4d' : '#e2e8f0',
      text: dark ? '#e8eef4' : '#1a202c',
      bubbleFill: dark ? 'rgba(66, 153, 225, 0.6)' : 'rgba(66, 153, 225, 0.5)',
      bubbleStroke: '#4299e1',
      bubbleSelected: '#48bb78',
      tooltipBg: dark ? '#1a2332' : '#ffffff',
      tooltipBorder: dark ? '#2d3a4d' : '#e2e8f0',
    };
  }

  // ==================== 主类 ====================

  class ParetoChart {
    constructor() {
      this.container = document.getElementById('pareto-container');
      this.svg = null;
      this.tooltip = document.getElementById('pareto-tooltip');
      this.solutions = [];
      this.selectedId = null;
      this.margin = { top: 20, right: 30, bottom: 50, left: 60 };
      this.width = 0;
      this.height = 0;
      this.xScale = null;
      this.yScale = null;
      this.rScale = null;
      this.bubbleGroup = null;

      this._setupResize();
      this._initSVG();
    }

    _setupResize() {
      if (window.ResizeObserver) {
        const ro = new ResizeObserver(() => this._onResize());
        ro.observe(this.container);
      } else {
        window.addEventListener('resize', () => this._onResize());
      }
    }

    _initSVG() {
      this.svg = d3.select('#pareto-chart');
      this._updateDimensions();
    }

    _updateDimensions() {
      const rect = this.container.getBoundingClientRect();
      this.width = Math.max(rect.width - this.margin.left - this.margin.right, 100);
      this.height = Math.max(rect.height - this.margin.top - this.margin.bottom, 100);
    }

    _onResize() {
      this._updateDimensions();
      if (this.solutions.length > 0) {
        this.render(this.solutions);
      }
    }

    /**
     * 渲染帕累托散点图
     * @param {Array} solutions - ParetoSolution[]
     */
    render(solutions) {
      this.solutions = solutions || [];
      this._updateDimensions();
      const colors = getColors();
      const { margin, width, height } = this;

      // 清空 SVG
      this.svg.selectAll('*').remove();

      if (this.solutions.length === 0) {
        this._renderEmpty(colors);
        return;
      }

      // 计算数据范围
      const xValues = this.solutions.map(s => avgDeptSatisfaction(s));
      const yValues = this.solutions.map(s => s.fairness_score || 0);
      const rValues = this.solutions.map(s => totalAssignments(s));

      const xMin = Math.min(...xValues);
      const xMax = Math.max(...xValues);
      const yMin = Math.min(...yValues);
      const yMax = Math.max(...yValues);
      const rMax = Math.max(...rValues, 1);

      // 添加缓冲防止气泡贴边
      const xPad = (xMax - xMin) * 0.1 || 0.1;
      const yPad = (yMax - yMin) * 0.1 || 0.1;

      // 创建比例尺
      this.xScale = d3.scaleLinear()
        .domain([Math.max(0, xMin - xPad), Math.min(1, xMax + xPad)])
        .range([0, width])
        .nice();

      this.yScale = d3.scaleLinear()
        .domain([Math.max(0, yMin - yPad), Math.min(1, yMax + yPad)])
        .range([height, 0])
        .nice();

      this.rScale = d3.scaleSqrt()
        .domain([0, rMax])
        .range([4, Math.min(width, height) * 0.12]);

      // 创建主分组
      const g = this.svg
        .attr('width', width + margin.left + margin.right)
        .attr('height', height + margin.top + margin.bottom)
        .append('g')
        .attr('transform', `translate(${margin.left},${margin.top})`);

      this.bubbleGroup = g.append('g').attr('class', 'bubbles');

      // 绘制网格线
      this._drawGrid(g, colors, width, height);

      // 绘制坐标轴
      this._drawAxes(g, colors);

      // 绘制气泡
      this._drawBubbles(g, colors);

      // 绘制轴标签
      this._drawLabels(g, colors);
    }

    _renderEmpty(colors) {
      this.svg.selectAll('*').remove();
      this.svg
        .attr('width', '100%')
        .attr('height', '100%')
        .append('text')
        .attr('x', '50%')
        .attr('y', '50%')
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'middle')
        .attr('fill', colors.axis)
        .style('font-size', '14px')
        .text('暂无优化方案数据，请先运行优化');
    }

    _drawGrid(g, colors, width, height) {
      const gridG = g.append('g').attr('class', 'grid');

      // 垂直网格线
      gridG.selectAll('.grid-x')
        .data(this.xScale.ticks(6))
        .enter()
        .append('line')
        .attr('class', 'grid-x')
        .attr('x1', d => this.xScale(d))
        .attr('x2', d => this.xScale(d))
        .attr('y1', 0)
        .attr('y2', height)
        .attr('stroke', colors.grid)
        .attr('stroke-dasharray', '3,3')
        .attr('opacity', 0.6);

      // 水平网格线
      gridG.selectAll('.grid-y')
        .data(this.yScale.ticks(6))
        .enter()
        .append('line')
        .attr('class', 'grid-y')
        .attr('x1', 0)
        .attr('x2', width)
        .attr('y1', d => this.yScale(d))
        .attr('y2', d => this.yScale(d))
        .attr('stroke', colors.grid)
        .attr('stroke-dasharray', '3,3')
        .attr('opacity', 0.6);
    }

    _drawAxes(g, colors) {
      // X 轴
      const xAxisG = g.append('g')
        .attr('class', 'x-axis')
        .attr('transform', `translate(0,${this.height})`);

      xAxisG.call(
        d3.axisBottom(this.xScale)
          .ticks(6)
          .tickFormat(d => (d * 100).toFixed(0) + '%')
      );

      xAxisG.selectAll('line, path').attr('stroke', colors.axis);
      xAxisG.selectAll('text').attr('fill', colors.axis).style('font-size', '11px');

      // Y 轴
      const yAxisG = g.append('g').attr('class', 'y-axis');

      yAxisG.call(
        d3.axisLeft(this.yScale)
          .ticks(6)
          .tickFormat(d => d.toFixed(2))
      );

      yAxisG.selectAll('line, path').attr('stroke', colors.axis);
      yAxisG.selectAll('text').attr('fill', colors.axis).style('font-size', '11px');
    }

    _drawLabels(g, colors) {
      // X 轴标签
      g.append('text')
        .attr('class', 'x-label')
        .attr('x', this.width / 2)
        .attr('y', this.height + this.margin.bottom - 8)
        .attr('text-anchor', 'middle')
        .attr('fill', colors.text)
        .style('font-size', '12px')
        .style('font-weight', '500')
        .text('科室平均满意度');

      // Y 轴标签
      g.append('text')
        .attr('class', 'y-label')
        .attr('transform', 'rotate(-90)')
        .attr('x', -this.height / 2)
        .attr('y', -this.margin.left + 14)
        .attr('text-anchor', 'middle')
        .attr('fill', colors.text)
        .style('font-size', '12px')
        .style('font-weight', '500')
        .text('公平性指数');
    }

    _drawBubbles(g, colors) {
      const self = this;

      const bubbles = g.selectAll('.bubble')
        .data(this.solutions)
        .enter()
        .append('circle')
        .attr('class', 'bubble')
        .attr('cx', d => this.xScale(avgDeptSatisfaction(d)))
        .attr('cy', d => this.yScale(d.fairness_score || 0))
        .attr('r', d => this.rScale(totalAssignments(d)))
        .attr('fill', colors.bubbleFill)
        .attr('stroke', colors.bubbleStroke)
        .attr('stroke-width', 1.5)
        .attr('opacity', 0)
        .style('cursor', 'pointer');

      // 动画入场
      bubbles.transition()
        .duration(400)
        .delay((_, i) => i * 20)
        .attr('opacity', 1);

      // 鼠标悬停
      bubbles
        .on('mouseenter', function (event, d) {
          d3.select(this)
            .attr('stroke-width', 2.5)
            .attr('opacity', 1);

          self._showTooltip(event, d);
        })
        .on('mousemove', function (event, d) {
          self._moveTooltip(event);
        })
        .on('mouseleave', function (event, d) {
          if (self.selectedId !== d.solution_id) {
            d3.select(this)
              .attr('stroke-width', 1.5)
              .attr('opacity', 0.85);
          }
          self._hideTooltip();
        })
        .on('click', function (event, d) {
          self._selectBubble(d);
        });
    }

    _showTooltip(event, solution) {
      const avgSat = avgDeptSatisfaction(solution);
      const total = totalAssignments(solution);
      const depts = Object.keys(solution.department_satisfaction || {});
      const fairness = solution.fairness_score || 0;

      this.tooltip.innerHTML = `
        <div style="font-weight:600;margin-bottom:6px;font-size:13px;">方案 ${solution.solution_id}</div>
        <div style="display:flex;flex-direction:column;gap:3px;font-size:12px;">
          <div><span style="color:#a0aec0;">科室数:</span> ${depts.length}</div>
          <div><span style="color:#a0aec0;">分配人数:</span> ${total}</div>
          <div><span style="color:#a0aec0;">平均满意度:</span> ${(avgSat * 100).toFixed(1)}%</div>
          <div><span style="color:#a0aec0;">公平性指数:</span> ${fairness.toFixed(3)}</div>
        </div>
      `;
      this.tooltip.style.display = 'block';
      this._moveTooltip(event);
    }

    _moveTooltip(event) {
      if (!this.tooltip || this.tooltip.style.display === 'none') return;
      const rect = this.container.getBoundingClientRect();
      let x = event.clientX - rect.left + 12;
      let y = event.clientY - rect.top - 10;
      // 防止超出右侧
      if (x + 160 > rect.width) x = event.clientX - rect.left - 170;
      this.tooltip.style.left = x + 'px';
      this.tooltip.style.top = y + 'px';
    }

    _hideTooltip() {
      if (this.tooltip) this.tooltip.style.display = 'none';
    }

    _selectBubble(solution) {
      // 取消之前选中
      this.bubbleGroup.selectAll('.bubble')
        .attr('fill', getColors().bubbleFill)
        .attr('stroke', getColors().bubbleStroke)
        .attr('stroke-width', 1.5)
        .attr('opacity', 0.85);

      if (this.selectedId === solution.solution_id) {
        // 取消选中
        this.selectedId = null;
        this._hideTooltip();
        this._dispatchSelectionEvent(null);
        return;
      }

      this.selectedId = solution.solution_id;

      // 高亮选中气泡
      this.bubbleGroup.selectAll('.bubble')
        .filter(d => d.solution_id === solution.solution_id)
        .attr('fill', getColors().bubbleSelected)
        .attr('stroke', getColors().bubbleSelected)
        .attr('stroke-width', 2.5)
        .attr('opacity', 1);

      // 降低其他气泡透明度
      this.bubbleGroup.selectAll('.bubble')
        .filter(d => d.solution_id !== solution.solution_id)
        .attr('opacity', 0.4);

      this._dispatchSelectionEvent(solution);
    }

    _dispatchSelectionEvent(solution) {
      window.dispatchEvent(new CustomEvent('pareto-solution-selected', {
        detail: { solution }
      }));
    }

    /**
     * 选中指定方案
     */
    selectSolution(solutionId) {
      if (!solutionId || !this.solutions.length) return;
      const solution = this.solutions.find(s => s.solution_id === solutionId);
      if (solution) this._selectBubble(solution);
    }

    /**
     * 获取当前选中方案ID
     */
    getSelectedId() {
      return this.selectedId;
    }

    /**
     * 获取当前解决方案列表
     */
    getSolutions() {
      return this.solutions;
    }

    /**
     * 重新渲染（保留选中状态）
     */
    refresh() {
      if (this.solutions.length > 0) {
        const selectedId = this.selectedId;
        this.render(this.solutions);
        if (selectedId) this.selectSolution(selectedId);
      }
    }
  }

  // 导出到全局
  window.ParetoChart = ParetoChart;
})();
