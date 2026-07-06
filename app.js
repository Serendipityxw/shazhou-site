import {
  ADMISSION_PROVINCES,
  PROVINCES,
  SCORE_SEGMENTS_2025,
  estimateRankFromScore,
  recommendMajors,
} from './recommender.js';

const form = document.querySelector('#candidate-form');
const resetButton = document.querySelector('#reset-button');
const provinceSelect = document.querySelector('select[name="province"]');
const summaryRow = document.querySelector('#summary-row');
const resultToolbar = document.querySelector('#result-toolbar');
const sortSelect = document.querySelector('#sort-select');
const bucketTabs = document.querySelector('#bucket-tabs');
const recommendations = document.querySelector('#recommendations');
let hasQueried = false;
let currentResult = [];

const bucketClass = {
  冲: 'challenge',
  稳: 'match',
  保: 'safe',
};

renderProvinceOptions();
render();

form.addEventListener('input', renderPending);
form.addEventListener('change', renderPending);
form.addEventListener('submit', (event) => {
  event.preventDefault();
  hasQueried = true;
  render();
});
sortSelect.addEventListener('change', () => {
  if (!hasQueried || !currentResult.length) return;
  const sortedResult = sortRecommendations(currentResult, sortSelect.value);
  renderRecommendations(readInput(), sortedResult, sortSelect.value !== 'recommend' && !sortedResult.length);
});
resetButton.addEventListener('click', () => {
  form.reset();
  provinceSelect.value = '江苏';
  form.elements.score.value = '0';
  form.elements.rank.value = '0';
  form.elements.batch.value = '专科普通批';
  sortSelect.value = 'recommend';
  hasQueried = false;
  renderPending();
});

function renderProvinceOptions() {
  provinceSelect.innerHTML = PROVINCES.map((province) => `
    <option value="${province}" ${province === '江苏' ? 'selected' : ''}>${province}</option>
  `).join('');
}

function readInput() {
  const data = new FormData(form);
  const subjects = data.getAll('subjects');
  const province = data.get('province');
  const score = Number(data.get('score'));
  const rawRank = data.get('rank');
  const hasRankInput = rawRank !== null && rawRank !== '';
  const rankInput = Number(rawRank);
  const segmentSubject = getSegmentSubject(province, subjects);
  const estimatedRank = estimateRankFromScore({
    province,
    score,
    subject: segmentSubject,
    segmentsByProvince: SCORE_SEGMENTS_2025,
  });

  return {
    province,
    score,
    rank: Number.isFinite(estimatedRank) ? estimatedRank : (hasRankInput && Number.isFinite(rankInput) ? rankInput : null),
    rawRank: hasRankInput && Number.isFinite(rankInput) ? rankInput : null,
    rankCorrected: Number.isFinite(estimatedRank),
    batch: data.get('batch'),
    subjects,
    segmentSubject,
    gender: data.get('gender'),
  };
}

function render() {
  if (!hasQueried) {
    renderPending();
    return;
  }

  const input = readInput();
  currentResult = recommendMajors(input);
  resultToolbar.hidden = !currentResult.length;
  renderSummary(input, currentResult);
  renderBuckets(currentResult);
  const sortedResult = sortRecommendations(currentResult, sortSelect.value);
  renderRecommendations(input, sortedResult, sortSelect.value !== 'recommend' && !sortedResult.length);
}

function renderPending() {
  currentResult = [];
  summaryRow.innerHTML = '';
  resultToolbar.hidden = true;
  bucketTabs.innerHTML = '';
  recommendations.innerHTML = `
    <div class="empty-state">
      请先填写考生省份、高考分数、全省位次、批次和性别，再选择再选科目，点击“查询推荐专业”进入专业推荐。
    </div>
  `;
}

function renderSummary() {
  summaryRow.innerHTML = '';
}

function sortRecommendations(result, sortMode) {
  const sorted = sortMode === 'recommend'
    ? [...result]
    : result.filter((major) => major.admissionProbability > 0);
  switch (sortMode) {
    case 'code':
      return sorted.sort((a, b) => compareMajorCode(a, b) || compareMajorName(a, b));
    case 'plan':
      return sorted.sort((a, b) => b.activePlan2026 - a.activePlan2026 || compareMajorCode(a, b));
    case 'probability':
      return sorted.sort((a, b) => b.admissionProbability - a.admissionProbability || compareMajorCode(a, b));
    default:
      return sortByBucketOrder(sorted);
  }
}

function sortByBucketOrder(result) {
  const bucketOrder = { 冲: 0, 稳: 1, 保: 2 };
  return result.sort((a, b) => {
    const aOrder = a.admissionProbability === 0 ? 3 : bucketOrder[a.bucket] ?? 3;
    const bOrder = b.admissionProbability === 0 ? 3 : bucketOrder[b.bucket] ?? 3;
    return aOrder - bOrder || b.totalScore - a.totalScore || compareMajorCode(a, b);
  });
}

function compareMajorCode(a, b) {
  const aCode = a.officialCode || '999999';
  const bCode = b.officialCode || '999999';
  return String(aCode).localeCompare(String(bCode), 'zh-CN', { numeric: true });
}

function compareMajorName(a, b) {
  return a.name.localeCompare(b.name, 'zh-Hans-CN');
}

function renderBuckets(result) {
  const counts = countBuckets(result);
  bucketTabs.innerHTML = ['冲', '稳', '保'].map((bucket) => `
    <div class="bucket-tab ${bucketClass[bucket]}">
      <span>${bucketLabel(bucket)}</span>
      <strong>${counts[bucket]} 个专业</strong>
    </div>
  `).join('');
}

function renderRecommendations(input, result, filteredBySort = false) {
  if (!ADMISSION_PROVINCES.includes(input.province)) {
    recommendations.innerHTML = `
      <div class="empty-state">
        ${input.province} 已接入一分一段表，但当前 Word 招生计划中暂无该省专业计划。请补充该省招生计划后重新生成数据。
      </div>
    `;
    return;
  }

  if (!result.length) {
    recommendations.innerHTML = `
      <div class="empty-state">
        ${filteredBySort ? '当前排序已自动过滤录取概率为0的专业，暂无可显示专业。' : '当前条件下没有可推荐专业。请检查批次、选科是否与该省招生计划匹配。'}
      </div>
    `;
    return;
  }

  recommendations.innerHTML = result.map((major, index) => `
    <article class="major-card ${displayBucketClass(major)}${major.admissionProbability === 0 ? ' zero-probability' : ''}">
      <div class="major-top">
        <div>
          <h3 class="major-name">${index + 1}. ${major.name}</h3>
          <div class="major-meta">
            招生代码 ${major.schoolCode} · 专业代码 ${major.officialCode || '待核'} · ${major.activeGroupLabel} · ${major.subjectRequirement.length ? major.subjectRequirement.join(' / ') : '选科不限'}
          </div>
          <p class="major-direction">${major.collegeName || major.college || major.category} · ${major.officialDirection}</p>
        </div>
        <span class="badge ${displayBucketClass(major)}">${displayBucketLabel(major)}</span>
      </div>

      <div class="score-grid official-grid">
        ${scoreBox('2026计划', `${major.activePlan2026}人`)}
        ${scoreBox('录取概率', major.admissionProbabilityLabel)}
        ${scoreBox('2025最低分', formatAdmissionValue(readAdmissionDisplayValue(major.activeAdmission2025, 'minScore', 'fallbackMinScore')))}
        ${scoreBox('2025最低位次', formatAdmissionValue(readAdmissionDisplayValue(major.activeAdmission2025, 'minRank', 'fallbackMinRank'), true))}
        ${scoreBox('学费/学制', formatTuitionDuration(major))}
      </div>

      <div class="tag-row">
        <span>${major.category}</span>
        <span>${major.province}</span>
      </div>

      <ul class="reason-list">
        ${major.reasons.map((reason) => `<li>${reason}</li>`).join('')}
      </ul>

      ${major.admissionProbability === 0 ? '<div class="zero-advice">录取概率为0，建议换报考院校</div>' : ''}

      <div class="rank-history">
        <span>参考口径：${major.activeGroupLabel}</span>
        <span>招生批次：${displayBatch(major.batch)}</span>
        ${renderAdmissionGroupMeta(major.activeAdmission2025)}
      </div>

    </article>
  `).join('');
}

function getSegmentSubject(province, subjects) {
  const provinceSegments = SCORE_SEGMENTS_2025[province] || [];
  if (provinceSegments.some((segment) => segment.subject === '综合')) return '综合';
  if (subjects.includes('历史') && !subjects.includes('物理')) return '历史';
  if (subjects.includes('物理')) return '物理';
  return '综合';
}

function metric(label, value) {
  return `
    <div class="metric">
      <span>${label}</span>
      <strong>${value}</strong>
    </div>
  `;
}

function scoreBox(label, value) {
  const longTextClass = String(value).length > 8 ? ' long-text' : '';
  return `
    <div class="score-box${longTextClass}">
      <span>${label}</span>
      <strong>${value}</strong>
    </div>
  `;
}

function formatTuitionDuration(major) {
  const tuition = formatNumber(major.tuition);
  const tuitionLabel = tuition === '-' ? '-' : `${tuition}元`;
  return `${tuitionLabel} · ${major.duration || '-'}`;
}

function renderAdmissionGroupMeta(admission) {
  if (!admission) return '';
  return [
    admission.groupCode ? `<span>2025专业组：${admission.groupCode}</span>` : '',
    formatAdmissionValue(admission.controlLine) !== '-' ? `<span>省控线：${formatAdmissionValue(admission.controlLine)}</span>` : '',
    admission.subjectRequirement ? `<span>组内选科：${admission.subjectRequirement}</span>` : '',
  ].join('');
}

function readAdmissionDisplayValue(admission, primaryKey, fallbackKey) {
  if (!admission) return null;
  return admission[primaryKey] ?? admission[fallbackKey] ?? null;
}

function formatAdmissionValue(value, isRank = false) {
  if (value === null || value === undefined || value === '') return '-';
  const number = Number(value);
  if (!Number.isFinite(number)) return '-';
  return isRank ? formatNumber(number) : number;
}

function countBuckets(result) {
  return result.reduce((counts, major) => {
    if (major.admissionProbability > 0 && counts[major.bucket] !== undefined) {
      counts[major.bucket] += 1;
    }
    return counts;
  }, { 冲: 0, 稳: 0, 保: 0 });
}

function bucketLabel(bucket) {
  return {
    冲: '可冲专业',
    稳: '稳妥专业',
    保: '保底专业',
  }[bucket];
}

function displayBucketClass(major) {
  return major.admissionProbability === 0 ? 'blocked' : bucketClass[major.bucket];
}

function displayBucketLabel(major) {
  return major.admissionProbability === 0 ? '不推荐' : major.bucket;
}

function displayBatch(batch) {
  return batch === '专科批' ? '专科普通批' : batch;
}

function formatRankStatus(input) {
  if (!Number.isFinite(input.rank)) return '待估算';
  const suffix = input.rankCorrected ? '（按分数校正）' : '';
  return `${formatNumber(input.rank)}${suffix}`;
}

function formatNumber(value) {
  if (value === null || value === undefined || value === '') return '-';
  const number = Number(value);
  if (!Number.isFinite(number)) return '-';
  return number.toLocaleString('zh-CN');
}
