/**
 * 满意度排名表格
 * 功能：科室/护士满意度排名、排序、搜索过滤、CSV导出、分页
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
      bgSecondary: dark ? '#1a2332' : '#ffffff',
      bgTertiary: dark ? '#232d3f' : '#eef1f5',
      textPrimary: dark ? '#e8eef4' : '#1a202c',
      textSecondary: dark ? '#a0aec0' : '#4a5568',
      textMuted: dark ? '#5a6778' : '#a0aec0',
      borderColor: dark ? '#2d3a4d' : '#e2e8f0',
      accentColor: '#4299e1',
      successColor: '#48bb78',
      warningColor: '#ed8936',
      dangerColor: '#f56565',
    };
  }

  /**
   * 获取满意度颜色（渐变：红→黄→绿）
   */
  function getScoreColor(score) {
    if (score >= 0.8) return '#48bb78';
    if (score >= 0.6) return '#68d391';
    if (score >= 0.4) return '#ecc94b';
    if (score >= 0.2) return '#ed8936';
    return '#f56565';
  }

  // ==================== 主类 ====================

  class RankingTable {
    constructor() {
      // DOM elements
      this.tabButtons = document.querySelectorAll('.ranking-tab');
      this.searchInput = document.getElementById('ranking-search');
      this.sortSelect = document.getElementById('ranking-sort');
      this.exportBtn = document.getElementById('btn-ranking-csv');
      this.tableHead = document.getElementById('ranking-table-head');
      this.tableBody = document.getElementById('ranking-table-body');
      this.paginationEl = document.getElementById('ranking-pagination');

      // State
      this.currentTab = 'dept'; // 'dept' | 'nurse'
      this.currentSort = 'dept'; // 'dept' | 'nurse'
      this.sortColumn = 'score';
      this.sortDirection = 'desc'; // 'asc' | 'desc'
      this.searchQuery = '';
      this.solutions = [];
      this.currentSolution = null;
      this.pageSize = 10;
      this.currentPage = 1;

      // Data cache
      this.deptData = [];
      this.nurseData = [];

      this._init();
    }

    _init() {
      this._bindEvents();
      this._updateTableHeaders();
    }

    _bindEvents() {
      const self = this;

      // Tab switching
      this.tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
          const tab = btn.getAttribute('data-tab');
          if (tab === self.currentTab) return;
          self.currentTab = tab;
          self.currentSort = tab;
          self.sortSelect.value = tab;
          self.currentPage = 1;
          self._updateTabButtons();
          self._updateTableHeaders();
          self._render();
        });
      });

      // Search
      if (this.searchInput) {
        this.searchInput.addEventListener('input', (e) => {
          this.searchQuery = e.target.value.trim().toLowerCase();
          this.currentPage = 1;
          this._render();
        });
      }

      // Sort select change
      if (this.sortSelect) {
        this.sortSelect.addEventListener('change', (e) => {
          this.currentSort = e.target.value;
          this.currentTab = e.target.value;
          this.currentPage = 1;
          this._updateTabButtons();
          this._updateTableHeaders();
          this._render();
        });
      }

      // Export CSV
      if (this.exportBtn) {
        this.exportBtn.addEventListener('click', () => {
          this._exportCSV();
        });
      }

      // Listen for solution selection events
      window.addEventListener('pareto-solution-selected', (e) => {
        if (e.detail && e.detail.solution) {
          this.currentSolution = e.detail.solution;
          this._prepareData();
          this._render();
          this._enableExport();
        }
      });

      // Listen for data loaded events
      window.addEventListener('solutions-loaded', (e) => {
        if (e.detail && e.detail.solutions) {
          this.solutions = e.detail.solutions;
          if (this.solutions.length > 0 && !this.currentSolution) {
            this.currentSolution = this.solutions[0];
          }
          this._prepareData();
          this._render();
          this._enableExport();
        }
      });
    }

    _updateTabButtons() {
      this.tabButtons.forEach(btn => {
        const tab = btn.getAttribute('data-tab');
        btn.classList.toggle('active', tab === this.currentTab);
      });
    }

    _updateTableHeaders() {
      if (!this.tableHead) return;
      const colors = getColors();
      const isDept = this.currentTab === 'dept';

      const headers = isDept
        ? [
            { key: 'rank', label: '排名', sortable: true },
            { key: 'dept', label: '科室', sortable: true },
            { key: 'score', label: '满意度', sortable: true },
            { key: 'assignments', label: '分配人数', sortable: true },
            { key: 'trend', label: '趋势', sortable: false },
          ]
        : [
            { key: 'rank', label: '排名', sortable: true },
            { key: 'nurseId', label: '工号', sortable: true },
            { key: 'name', label: '姓名', sortable: false },
            { key: 'dept', label: '科室', sortable: true },
            { key: 'score', label: '满意度', sortable: true },
            { key: 'assignments', label: '夜班次数', sortable: true },
          ];

      this.tableHead.innerHTML = headers.map(h => {
        const sortClass = h.sortable && this.sortColumn === h.key
          ? (this.sortDirection === 'asc' ? 'sorted-asc' : 'sorted-desc')
          : '';
        return `<th class="${sortClass}" data-column="${h.key}" ${h.sortable ? 'style="cursor:pointer"' : ''}>${h.label}</th>`;
      }).join('');

      // Bind header click for sorting
      this.tableHead.querySelectorAll('th[data-column]').forEach(th => {
        th.addEventListener('click', () => {
          const col = th.getAttribute('data-column');
          if (this.sortColumn === col) {
            this.sortDirection = this.sortDirection === 'asc' ? 'desc' : 'asc';
          } else {
            this.sortColumn = col;
            this.sortDirection = 'desc';
          }
          this.currentPage = 1;
          this._render();
        });
      });
    }

    _prepareData() {
      if (!this.currentSolution) {
        this.deptData = [];
        this.nurseData = [];
        return;
      }

      const sol = this.currentSolution;
      const deptSat = sol.department_satisfaction || {};
      const nurseSat = sol.nurse_satisfaction || {};
      const assignments = sol.assignments || {};

      // Prepare department data
      this.deptData = Object.entries(deptSat).map(([dept, score]) => ({
        dept,
        score,
        assignments: assignments[dept] ? assignments[dept].length : 0,
      }));

      // Prepare nurse data
      this.nurseData = Object.entries(nurseSat).map(([nurseId, score]) => {
        // Find department for this nurse
        let dept = '未知';
        for (const [d, nurses] of Object.entries(assignments)) {
          if (nurses.includes(nurseId)) {
            dept = d;
            break;
          }
        }
        // Count assignments for this nurse
        let nightCount = 0;
        for (const nurses of Object.values(assignments)) {
          if (nurses.includes(nurseId)) nightCount++;
        }
        return {
          nurseId,
          name: nurseId.replace(/^N/, '护士'), // Fallback name
          dept,
          score,
          assignments: nightCount,
        };
      });
    }

    _getFilteredData() {
      let data = this.currentTab === 'dept' ? this.deptData : this.nurseData;

      // Apply search filter
      if (this.searchQuery) {
        data = data.filter(row => {
          if (this.currentTab === 'dept') {
            return row.dept.toLowerCase().includes(this.searchQuery);
          } else {
            return (
              row.nurseId.toLowerCase().includes(this.searchQuery) ||
              row.name.toLowerCase().includes(this.searchQuery) ||
              row.dept.toLowerCase().includes(this.searchQuery)
            );
          }
        });
      }

      // Apply sort
      data = [...data].sort((a, b) => {
        let aVal = a[this.sortColumn];
        let bVal = b[this.sortColumn];

        // Handle string comparison
        if (typeof aVal === 'string') {
          aVal = aVal.toLowerCase();
          bVal = bVal.toLowerCase();
        }

        if (aVal < bVal) return this.sortDirection === 'asc' ? -1 : 1;
        if (aVal > bVal) return this.sortDirection === 'asc' ? 1 : -1;
        return 0;
      });

      return data;
    }

    _render() {
      if (!this.tableBody) return;

      const data = this._getFilteredData();
      const colors = getColors();
      const totalPages = Math.max(1, Math.ceil(data.length / this.pageSize));
      if (this.currentPage > totalPages) this.currentPage = totalPages;

      const start = (this.currentPage - 1) * this.pageSize;
      const end = start + this.pageSize;
      const pageData = data.slice(start, end);

      if (pageData.length === 0) {
        this.tableBody.innerHTML = `
          <tr>
            <td colspan="6" style="text-align:center;padding:40px;color:${colors.textMuted}">
              ${this.searchQuery ? '没有匹配的结果' : '暂无数据，请先运行优化'}
            </td>
          </tr>
        `;
        this.paginationEl.innerHTML = '';
        return;
      }

      // Render rows
      const startRank = start + 1;
      this.tableBody.innerHTML = pageData.map((row, idx) => {
        const rank = startRank + idx;
        const rankClass = rank <= 3 ? `style="color:${rank === 1 ? '#ecc94b' : rank === 2 ? '#a0aec0' : '#cd7f32'}"` : '';
        const scoreColor = getScoreColor(row.score);
        const scorePercent = (row.score * 100).toFixed(1);

        if (this.currentTab === 'dept') {
          const trendIcon = row.score >= 0.7 ? '↑' : row.score >= 0.4 ? '→' : '↓';
          const trendColor = row.score >= 0.7 ? colors.successColor : row.score >= 0.4 ? colors.warningColor : colors.dangerColor;
          return `
            <tr>
              <td class="rank-cell" ${rankClass}>${rank}</td>
              <td style="font-weight:500;color:${colors.textPrimary}">${row.dept}</td>
              <td>
                <div class="score-bar">
                  <div class="score-bar-bg">
                    <div class="score-bar-fill" style="width:${scorePercent}%;background:${scoreColor}"></div>
                  </div>
                  <span class="score-value" style="color:${scoreColor}">${scorePercent}%</span>
                </div>
              </td>
              <td style="color:${colors.textSecondary}">${row.assignments}</td>
              <td style="color:${trendColor};font-weight:600">${trendIcon}</td>
            </tr>
          `;
        } else {
          return `
            <tr>
              <td class="rank-cell" ${rankClass}>${rank}</td>
              <td style="font-family:var(--font-mono);color:${colors.textSecondary}">${row.nurseId}</td>
              <td style="font-weight:500;color:${colors.textPrimary}">${row.name}</td>
              <td style="color:${colors.textSecondary}">${row.dept}</td>
              <td>
                <div class="score-bar">
                  <div class="score-bar-bg">
                    <div class="score-bar-fill" style="width:${scorePercent}%;background:${scoreColor}"></div>
                  </div>
                  <span class="score-value" style="color:${scoreColor}">${scorePercent}%</span>
                </div>
              </td>
              <td style="color:${colors.textSecondary}">${row.assignments}</td>
            </tr>
          `;
        }
      }).join('');

      // Render pagination
      this._renderPagination(totalPages);
    }

    _renderPagination(totalPages) {
      if (!this.paginationEl) return;
      const colors = getColors();

      if (totalPages <= 1) {
        this.paginationEl.innerHTML = '';
        return;
      }

      let html = '';

      // Prev button
      html += `<button ${this.currentPage <= 1 ? 'disabled' : ''} data-page="${this.currentPage - 1}">上一页</button>`;

      // Page numbers
      const maxVisible = 5;
      let startPage = Math.max(1, this.currentPage - Math.floor(maxVisible / 2));
      let endPage = Math.min(totalPages, startPage + maxVisible - 1);
      if (endPage - startPage < maxVisible - 1) {
        startPage = Math.max(1, endPage - maxVisible + 1);
      }

      if (startPage > 1) {
        html += `<button data-page="1">1</button>`;
        if (startPage > 2) html += `<span style="color:${colors.textMuted}">...</span>`;
      }

      for (let p = startPage; p <= endPage; p++) {
        const active = p === this.currentPage;
        html += `<button ${active ? 'style="background:var(--accent-color);color:#fff;border-color:var(--accent-color)"' : ''} data-page="${p}">${p}</button>`;
      }

      if (endPage < totalPages) {
        if (endPage < totalPages - 1) html += `<span style="color:${colors.textMuted}">...</span>`;
        html += `<button data-page="${totalPages}">${totalPages}</button>`;
      }

      // Next button
      html += `<button ${this.currentPage >= totalPages ? 'disabled' : ''} data-page="${this.currentPage + 1}">下一页</button>`;

      this.paginationEl.innerHTML = html;

      // Bind pagination events
      this.paginationEl.querySelectorAll('button[data-page]').forEach(btn => {
        btn.addEventListener('click', () => {
          const page = parseInt(btn.getAttribute('data-page'), 10);
          if (page >= 1 && page <= totalPages) {
            this.currentPage = page;
            this._render();
          }
        });
      });
    }

    _exportCSV() {
      const data = this._getFilteredData();
      if (data.length === 0) return;

      let headers, rows;

      if (this.currentTab === 'dept') {
        headers = ['排名', '科室', '满意度', '分配人数'];
        rows = data.map((row, idx) => [
          idx + 1,
          row.dept,
          (row.score * 100).toFixed(1) + '%',
          row.assignments,
        ]);
      } else {
        headers = ['排名', '工号', '姓名', '科室', '满意度', '夜班次数'];
        rows = data.map((row, idx) => [
          idx + 1,
          row.nurseId,
          row.name,
          row.dept,
          (row.score * 100).toFixed(1) + '%',
          row.assignments,
        ]);
      }

      // BOM for UTF-8
      const BOM = '\uFEFF';
      const csvContent = BOM + [
        headers.join(','),
        ...rows.map(r => r.map(v => `"${v}"`).join(',')),
      ].join('\n');

      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const timestamp = new Date().toISOString().slice(0, 10);
      const prefix = this.currentTab === 'dept' ? '科室排名' : '护士排名';
      a.href = url;
      a.download = `${prefix}_${timestamp}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    _enableExport() {
      if (this.exportBtn) {
        this.exportBtn.disabled = false;
      }
    }

    /**
     * 加载满意度报告数据
     * @param {Object} satisfactionReport - 满意度报告对象
     */
    loadSatisfactionReport(report) {
      if (!report) return;

      // Build dept data from report
      if (report.department_satisfaction) {
        this.deptData = Object.entries(report.department_satisfaction).map(([dept, item]) => ({
          dept,
          score: item.score || 0,
          assignments: item.assignment_count || 0,
        }));
      }

      // Build nurse data from report
      if (report.nurse_satisfaction) {
        this.nurseData = Object.entries(report.nurse_satisfaction).map(([nurseId, item]) => ({
          nurseId,
          name: item.name || nurseId,
          dept: item.department || '未知',
          score: item.score || 0,
          assignments: item.assignment_count || 0,
        }));
      }

      this._render();
      this._enableExport();
    }

    /**
     * 刷新表格
     */
    refresh() {
      this._prepareData();
      this._render();
    }
  }

  // 导出到全局
  window.RankingTable = RankingTable;
})();
