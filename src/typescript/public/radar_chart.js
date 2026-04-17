/**
 * 科室满意度雷达图（蜘蛛网图）
 * D3.js 实现：每个轴代表一个科室，半径代表满意度评分，支持多方案叠加对比
 */
(function () {
  'use strict';

  // ==================== 工具函数 ====================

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
      gridLevel: dark ? '#3d4a5d' : '#edf2f7',
      text: dark ? '#e8eef4' : '#1a202c',
      tooltipBg: dark ? '#1a2332' : '#ffffff',
      tooltipBorder: dark ? '#2d3a4d' : '#e2e8f0',
    };
  }

  /**
   * 默认科室颜色方案（用于多方案叠加）
   */
  const DEPT_COLORS = [
    '#4299e1', // 蓝色
    '#48bb78', // 绿色
    '#ed8936', // 橙色
    '#9f7aea', // 紫色
    '#f56565', // 红色
    '#38b2ac', // 青色
    '#ecc94b', // 黄色
    '#ed64a6', // 粉色
  ];

  /**
   * 根据索引获取科室颜色
   */
  function getDeptColor(index) {
    return DEPT_COLORS[index % DEPT_COLORS.length];
  }

  // ==================== 主类 ====================

  class RadarChart {
    constructor() {
      this.container = document.getElementById('radar-container');
      this.svg = null;
      this.tooltip = document.getElementById('radar-tooltip');
      this.legend = document.getElementById('radar-legend');
      this.solutions = [];           // 当前显示的解决方案列表
      this.selectedId = null;        // 当前选中的方案ID
      this.margin = { top: 40, right: 40, bottom: 40, left: 40 };
      this.width = 0;
      this.height = 0;
      this.radius = 0;
      this.centerX = 0;
      this.centerY = 0;
      this.angleStep = 0;
      this.departments = [];         // 科室列表（作为轴）
      this.allDepts = new Set();     // 所有出现的科室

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
      this.svg = d3.select('#radar-chart');
      this._updateDimensions();
    }

    _updateDimensions() {
      const rect = this.container.getBoundingClientRect();
      const size = Math.min(rect.width, rect.height);
      this.width = size;
      this.height = size;
      this.centerX = (rect.width - this.margin.left - this.margin.right) / 2;
      this.centerY = (rect.height - this.margin.top - this.margin.bottom) / 2;
      this.radius = Math.min(this.centerX, this.centerY) - 20;
    }

    _onResize() {
      this._updateDimensions();
      if (this.solutions.length > 0) {
        this.render(this.solutions);
      }
    }

    /**
     * 收集所有解决方案中的所有科室
     */
    _collectDepartments() {
      this.allDepts.clear();
      this.solutions.forEach(sol => {
        if (sol.department_satisfaction) {
          Object.keys(sol.department_satisfaction).forEach(dept => {
            this.allDepts.add(dept);
          });
        }
      });
      // 按字母顺序排序，保持一致性
      this.departments = Array.from(this.allDepts).sort();
      this.angleStep = (2 * Math.PI) / Math.max(this.departments.length, 1);
    }

    /**
     * 将直角坐标转换为极坐标
     */
    _toPolar(x, y) {
      const angle = Math.atan2(y, x);
      const r = Math.sqrt(x * x + y * y);
      return { angle, r };
    }

    /**
     * 获取科室在雷达图上的角度（从顶部开始，顺时针）
     */
    _getAngleForDept(index) {
      // 从顶部开始（-Math.PI/2），顺时针方向
      return -Math.PI / 2 + index * this.angleStep;
    }

    /**
     * 获取科室在雷达图上的点位置
     */
    _getPointForDept(deptIndex, value) {
      const angle = this._getAngleForDept(deptIndex);
      const r = this.radius * Math.max(0, Math.min(1, value));
      return {
        x: this.centerX + r * Math.cos(angle),
        y: this.centerY + r * Math.sin(angle),
      };
    }

    /**
     * 生成雷达图多边形的点路径
     */
    _generatePolygonPoints(solution) {
      if (!solution.department_satisfaction || this.departments.length === 0) {
        return '';
      }

      const points = this.departments.map((dept, i) => {
        const value = solution.department_satisfaction[dept] || 0;
        const pt = this._getPointForDept(i, value);
        return `${pt.x},${pt.y}`;
      });

      return points.join(' ');
    }

    /**
     * 渲染雷达图
     * @param {Array} solutions - ParetoSolution[]
     */
    render(solutions) {
      this.solutions = solutions || [];
      this._updateDimensions();
      const colors = getColors();

      // 清空 SVG
      this.svg.selectAll('*').remove();

      if (this.solutions.length === 0) {
        this._renderEmpty(colors);
        this._renderLegend([]);
        return;
      }

      // 收集所有科室
      this._collectDepartments();

      if (this.departments.length === 0) {
        this._renderEmpty(colors);
        this._renderLegend([]);
        return;
      }

      // 设置 SVG 尺寸
      const rect = this.container.getBoundingClientRect();
      this.svg
        .attr('width', rect.width)
        .attr('height', rect.height);

      // 创建主分组
      const g = this.svg.append('g')
        .attr('transform', `translate(${this.margin.left},${this.margin.top})`);

      // 绘制网格圆圈和轴线
      this._drawGrid(g, colors);

      // 绘制轴标签
      this._drawLabels(g, colors);

      // 绘制多边形
      this._drawPolygons(g, colors);
    }

    _renderEmpty(colors) {
      this.svg.selectAll('*').remove();
      const rect = this.container.getBoundingClientRect();
      this.svg
        .attr('width', rect.width || '100%')
        .attr('height', rect.height || '100%')
        .append('text')
        .attr('x', '50%')
        .attr('y', '50%')
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'middle')
        .attr('fill', colors.axis)
        .style('font-size', '14px')
        .text('暂无满意度数据，请先选择方案');
    }

    /**
     * 绘制网格（同心圆和轴线）
     */
    _drawGrid(g, colors) {
      const levels = 5; // 同心圆层数

      // 绘制同心圆
      for (let i = 1; i <= levels; i++) {
        const r = (this.radius * i) / levels;

        g.append('circle')
          .attr('cx', this.centerX)
          .attr('cy', this.centerY)
          .attr('r', r)
          .attr('fill', 'none')
          .attr('stroke', colors.gridLevel)
          .attr('stroke-width', 1)
          .attr('opacity', 0.6);

        // 添加百分比标签
        if (i < levels) {
          g.append('text')
            .attr('x', this.centerX + r + 3)
            .attr('y', this.centerY - 3)
            .attr('fill', colors.axis)
            .attr('font-size', '9px')
            .attr('opacity', 0.7)
            .text(`${Math.round((i / levels) * 100)}%`);
        }
      }

      // 绘制轴线（从中心到边缘）
      this.departments.forEach((_, i) => {
        const angle = this._getAngleForDept(i);
        const x2 = this.centerX + this.radius * Math.cos(angle);
        const y2 = this.centerY + this.radius * Math.sin(angle);

        g.append('line')
          .attr('x1', this.centerX)
          .attr('y1', this.centerY)
          .attr('x2', x2)
          .attr('y2', y2)
          .attr('stroke', colors.grid)
          .attr('stroke-width', 1)
          .attr('opacity', 0.5);
      });
    }

    /**
     * 绘制轴标签（科室名称）
     */
    _drawLabels(g, colors) {
      const labelRadius = this.radius + 20;

      this.departments.forEach((dept, i) => {
        const angle = this._getAngleForDept(i);
        const x = this.centerX + labelRadius * Math.cos(angle);
        const y = this.centerY + labelRadius * Math.sin(angle);

        // 根据角度调整文本对齐方式
        let textAnchor = 'middle';
        if (angle > Math.PI / 2 && angle < 3 * Math.PI / 2) {
          textAnchor = 'middle'; // 左侧
        } else if (Math.abs(angle - Math.PI / 2) < 0.1 || Math.abs(angle + Math.PI / 2) < 0.1) {
          textAnchor = 'middle'; // 正上方或正下方
        }

        // 截断过长的科室名
        const label = dept.length > 10 ? dept.substring(0, 8) + '...' : dept;

        g.append('text')
          .attr('x', x)
          .attr('y', y)
          .attr('text-anchor', textAnchor)
          .attr('dominant-baseline', 'middle')
          .attr('fill', colors.text)
          .attr('font-size', '11px')
          .attr('font-weight', '500')
          .text(label);
      });
    }

    /**
     * 绘制多边形（各方案的满意度数据）
     */
    _drawPolygons(g, colors) {
      const self = this;

      // 为每个解决方案绘制多边形
      this.solutions.forEach((solution, solIndex) => {
        const polygonColor = getDeptColor(solIndex);
        const isSelected = self.selectedId === solution.solution_id;
        const opacity = isSelected ? 0.9 : 0.4;

        // 创建多边形点
        const points = self.departments.map((dept, i) => {
          const value = solution.department_satisfaction[dept] || 0;
          return self._getPointForDept(i, value);
        });

        // 绘制多边形
        const polygon = g.append('polygon')
          .attr('points', points.map(p => `${p.x},${p.y}`).join(' '))
          .attr('fill', polygonColor)
          .attr('fill-opacity', opacity)
          .attr('stroke', polygonColor)
          .attr('stroke-width', isSelected ? 2.5 : 1.5)
          .attr('opacity', 0)
          .style('cursor', 'pointer');

        // 动画入场
        polygon.transition()
          .duration(500)
          .delay(solIndex * 100)
          .attr('opacity', 1);

        // 绘制数据点
        points.forEach((pt, i) => {
          const dept = self.departments[i];
          const value = solution.department_satisfaction[dept] || 0;

          g.append('circle')
            .attr('cx', pt.x)
            .attr('cy', pt.y)
            .attr('r', isSelected ? 5 : 3.5)
            .attr('fill', polygonColor)
            .attr('stroke', '#fff')
            .attr('stroke-width', 1.5)
            .attr('opacity', 0)
            .style('cursor', 'pointer')
            .transition()
            .duration(500)
            .delay(solIndex * 100 + 200)
            .attr('opacity', 1);
        });

        // 鼠标悬停交互
        polygon
          .on('mouseenter', function (event) {
            d3.select(this)
              .attr('fill-opacity', 0.7)
              .attr('stroke-width', 2.5);
            self._showTooltip(event, solution, polygonColor);
          })
          .on('mousemove', function (event) {
            self._moveTooltip(event);
          })
          .on('mouseleave', function () {
            if (!isSelected) {
              d3.select(this)
                .attr('fill-opacity', 0.4)
                .attr('stroke-width', 1.5);
            }
            self._hideTooltip();
          })
          .on('click', function () {
            self._selectSolution(solution);
          });
      });

      // 更新图例
      this._renderLegend(this.solutions);
    }

    /**
     * 渲染图例
     */
    _renderLegend(solutions) {
      if (!this.legend) return;

      this.legend.innerHTML = solutions.map((sol, i) => {
        const color = getDeptColor(i);
        const isSelected = this.selectedId === sol.solution_id;
        const label = `方案 ${sol.solution_id}${isSelected ? ' ★' : ''}`;
        return `<span style="display:inline-flex;align-items:center;margin:4px 8px;">
          <span style="display:inline-block;width:12px;height:12px;background:${color};border-radius:2px;margin-right:4px;"></span>
          <span style="font-size:12px;">${label}</span>
        </span>`;
      }).join('');
    }

    _showTooltip(event, solution, color) {
      if (!this.tooltip) return;

      const depts = solution.department_satisfaction || {};
      const avgSat = Object.values(depts).reduce((a, b) => a + b, 0) / Math.max(Object.values(depts).length, 1);

      let deptsHtml = Object.entries(depts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([dept, score]) => `<div style="display:flex;justify-content:space-between;gap:12px;">
          <span style="color:#a0aec0;">${dept}:</span>
          <span style="font-weight:500;">${((score || 0) * 100).toFixed(1)}%</span>
        </div>`)
        .join('');

      if (Object.keys(depts).length > 5) {
        deptsHtml += `<div style="color:#718096;font-size:10px;margin-top:4px;">...还有${Object.keys(depts).length - 5}个科室</div>`;
      }

      this.tooltip.innerHTML = `
        <div style="display:flex;align-items:center;gap:6px;font-weight:600;margin-bottom:6px;font-size:13px;">
          <span style="display:inline-block;width:10px;height:10px;background:${color};border-radius:2px;"></span>
          方案 ${solution.solution_id}
        </div>
        <div style="margin-bottom:6px;padding-bottom:6px;border-bottom:1px solid rgba(255,255,255,0.1);">
          <span style="color:#a0aec0;">平均满意度:</span>
          <span style="font-weight:600;">${(avgSat * 100).toFixed(1)}%</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:2px;font-size:12px;">
          ${deptsHtml}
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
      if (x + 180 > rect.width) x = event.clientX - rect.left - 190;
      this.tooltip.style.left = x + 'px';
      this.tooltip.style.top = y + 'px';
    }

    _hideTooltip() {
      if (this.tooltip) this.tooltip.style.display = 'none';
    }

    _selectSolution(solution) {
      if (this.selectedId === solution.solution_id) {
        // 取消选中
        this.selectedId = null;
      } else {
        this.selectedId = solution.solution_id;
      }
      // 重新渲染以更新选中状态
      this.render(this.solutions);
      this._dispatchSelectionEvent(solution);
    }

    _dispatchSelectionEvent(solution) {
      window.dispatchEvent(new CustomEvent('radar-solution-selected', {
        detail: { solution }
      }));
    }

    /**
     * 设置当前显示的解决方案列表
     */
    setSolutions(solutions) {
      this.solutions = solutions || [];
      if (this.solutions.length > 0 && !this.selectedId) {
        // 默认选中第一个
        this.selectedId = this.solutions[0].solution_id;
      }
    }

    /**
     * 选中指定方案
     */
    selectSolution(solutionId) {
      this.selectedId = solutionId;
      if (this.solutions.length > 0) {
        this.render(this.solutions);
      }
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
  window.RadarChart = RadarChart;
})();