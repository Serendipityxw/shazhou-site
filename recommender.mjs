import { ADMISSION_PLANS_2026 } from './data/admission-plans-2026.mjs';
import { PROVINCE_ADMISSION_HISTORY } from './data/province-admission-history.mjs';
import { PROVINCE_ADMISSION_2025 } from './data/province-admission-2025.mjs';
import { SCORE_SEGMENTS_2025 } from './data/score-segments-2025.mjs';

export { ADMISSION_PLANS_2026, PROVINCE_ADMISSION_HISTORY, PROVINCE_ADMISSION_2025, SCORE_SEGMENTS_2025 };

export const DATA_SOURCES = [
  {
    name: '本地文件：沙洲职业工学院招生.docx',
    url: '',
    note: '作为 2026 招生计划主口径，已提取江苏、贵州、安徽、山东、河南、广西专业计划和招生代码。',
  },
  {
    name: '本地文件：2025一分一段.xlsx',
    url: '',
    note: '已按 2025一分一段.xlsx 对齐河南、贵州、广西、安徽、山东、江苏，用于按考生省份和科类估算位次。',
  },
  {
    name: '2025 沙洲职业工学院各省投档线',
    url: 'https://zs.szit.edu.cn/info/1005/6105.htm',
    note: '已接入贵州、广西、江苏、安徽、山东省级最低投档分/位次；河南暂待补。',
  },
];

export const SAMPLE_MAJORS = ADMISSION_PLANS_2026;
export const PROVINCES = Object.keys(SCORE_SEGMENTS_2025);
export const ADMISSION_PROVINCES = Array.from(new Set(ADMISSION_PLANS_2026.map((major) => major.province)));

export function recommendMajors(input, majors = ADMISSION_PLANS_2026) {
  const normalized = normalizeInput(input);
  return majors
    .filter((major) => isEligible(major, normalized))
    .map((major) => scoreMajor(major, normalized))
    .filter((major) => major.activePlan2026 > 0)
    .sort((a, b) => b.totalScore - a.totalScore || b.activePlan2026 - a.activePlan2026 || a.name.localeCompare(b.name, 'zh-Hans-CN'));
}

export function estimateRankFromScore(inputOrScore, legacySegments = SCORE_SEGMENTS_2025, legacySubject = '物理') {
  const options = typeof inputOrScore === 'object'
    ? inputOrScore
    : { score: inputOrScore, segmentsByProvince: legacySegments, subject: legacySubject, province: '江苏' };

  const numericScore = Number(options.score);
  if (!Number.isFinite(numericScore)) return null;

  const segmentsByProvince = options.segmentsByProvince || SCORE_SEGMENTS_2025;
  const province = options.province || '江苏';
  const provinceSegments = Array.isArray(segmentsByProvince)
    ? segmentsByProvince
    : segmentsByProvince[province] || [];
  const subject = normalizeSubjectForSegments(options.subject, provinceSegments);

  const filtered = provinceSegments
    .filter((segment) => segment.subject === subject)
    .sort((a, b) => b.score - a.score);

  if (!filtered.length) return null;
  const matched = filtered.find((segment) => numericScore >= segment.score);
  if (!matched) return filtered.at(-1)?.maxRank ?? null;
  return Math.round((matched.minRank + matched.maxRank) / 2);
}

export function estimateScoreFromRank(options) {
  const numericRank = Number(options.rank);
  if (!Number.isFinite(numericRank)) return null;

  const segmentsByProvince = options.segmentsByProvince || SCORE_SEGMENTS_2025;
  const province = options.province || '江苏';
  const provinceSegments = Array.isArray(segmentsByProvince)
    ? segmentsByProvince
    : segmentsByProvince[province] || [];
  const subject = normalizeSubjectForSegments(options.subject, provinceSegments);

  const filtered = provinceSegments
    .filter((segment) => segment.subject === subject)
    .sort((a, b) => b.score - a.score);

  if (!filtered.length) return null;
  const matched = filtered.find((segment) => numericRank >= segment.minRank && numericRank <= segment.maxRank);
  if (matched) return matched.score;

  const aboveTop = filtered[0];
  if (numericRank < aboveTop.minRank) return aboveTop.score;
  return filtered.at(-1)?.score ?? null;
}

export function getScoreSegmentsForProvince(province, subject = '物理') {
  const segments = SCORE_SEGMENTS_2025[province] || [];
  const normalizedSubject = normalizeSubjectForSegments(subject, segments);
  return segments
    .filter((segment) => segment.subject === normalizedSubject)
    .slice(0, 12);
}

function normalizeInput(input) {
  const subjects = Array.isArray(input.subjects) ? input.subjects.filter(Boolean) : [];
  const province = input.province || '江苏';
  const group = resolvePlanGroup(province, subjects);
  const scoreSegments2026 = input.scoreSegments2026 || input.scoreSegments || SCORE_SEGMENTS_2025;
  const scoreSegments2025 = input.scoreSegments2025 || SCORE_SEGMENTS_2025;
  const scoreSegments2024 = input.scoreSegments2024 || input.score_segments_2024 || null;
  const scoreSegments2023 = input.scoreSegments2023 || input.score_segments_2023 || null;
  const segmentSubject = resolveSegmentSubject(province, subjects, scoreSegments2026);
  const numericScore = Number(input.score);
  const score = Number.isFinite(numericScore) ? numericScore : 0;
  const hasRankInput = input.rank !== null && input.rank !== undefined && input.rank !== '';
  const numericRank = Number(input.rank);
  const rankInput = hasRankInput && Number.isFinite(numericRank) ? numericRank : 999999;
  const estimatedRank = estimateRankFromScore({
    province,
    score,
    subject: segmentSubject,
    segmentsByProvince: scoreSegments2026,
  });

  return {
    province,
    score,
    rank: Number.isFinite(estimatedRank) ? estimatedRank : rankInput,
    batch: normalizeBatch(input.batch),
    subjects,
    gender: input.gender || 'unknown',
    group,
    segmentSubject,
    scoreSegments2026,
    scoreSegments2025,
    scoreSegments2024,
    scoreSegments2023,
    gamma: parseFiniteNumber(input.gamma) ?? 3,
    kSmooth: parseFiniteNumber(input.kSmooth) ?? 0.0005,
    vocControlLine2026: parseFiniteNumber(input.vocControlLine2026) ?? parseFiniteNumber(input.voc_control_line_2026),
    undergraduateLine: parseFiniteNumber(input.undergraduateLine) ?? parseFiniteNumber(input.ugControlLine2026) ?? parseFiniteNumber(input.ug_control_line_2026),
    predictedSchoolRank2026: parseFiniteNumber(input.predictedSchoolRank2026) ?? parseFiniteNumber(input.predicted_school_rank_2026),
  };
}

function resolvePlanGroup(province, subjects) {
  if (province === '山东') return 'physics';
  return subjects.includes('历史') && !subjects.includes('物理') ? 'history' : 'physics';
}

function resolveSegmentSubject(province, subjects, segmentsByProvince = SCORE_SEGMENTS_2025) {
  const provinceSegments = Array.isArray(segmentsByProvince)
    ? segmentsByProvince
    : segmentsByProvince[province] || [];
  if (provinceSegments.some((segment) => segment.subject === '综合')) return '综合';
  if (subjects.includes('历史') && !subjects.includes('物理')) return '历史';
  if (subjects.includes('物理')) return '物理';
  return '综合';
}

function normalizeSubjectForSegments(subject, segments) {
  if (segments.some((segment) => segment.subject === '综合')) return '综合';
  if (subject === '文科') return '历史';
  if (subject === '理科') return '物理';
  return subject || '综合';
}

function isEligible(major, input) {
  if (major.province !== input.province) return false;
  if (normalizeBatch(major.batch) !== input.batch) return false;
  if (!major.subjectRequirement?.length) return true;
  return major.subjectRequirement.some((subject) => input.subjects.includes(subject));
}

function normalizeBatch(batch) {
  if (batch === '普通批' || batch === '专科普通批') return '专科批';
  return batch || '专科批';
}

function scoreMajor(major, input) {
  const activeAdmission = major.admission2025?.[input.group] ?? PROVINCE_ADMISSION_2025[major.province]?.[input.group] ?? { minScore: null, minRank: null };
  const activeAdmissionHistory = getAdmissionHistory(major.province, input.group);
  const activePlan = major.plan2026?.[input.group] ?? 0;
  const activeCode = input.group === 'history' ? major.historyCode : major.physicsCode;
  const scoringAdmission = resolveScoringAdmission(major, activeAdmission, input, activeAdmissionHistory, activePlan);
  const hasAdmissionRank = Number.isFinite(scoringAdmission?.targetRank2026);
  const hasAdmissionScore = Number.isFinite(scoringAdmission?.majorScore2025) || Number.isFinite(scoringAdmission?.predictedMajorScore2026);
  const gap = hasAdmissionRank ? input.rank - scoringAdmission.targetRank2026 : null;
  const scoreGap = hasAdmissionScore ? input.score - (scoringAdmission.majorScore2025 ?? scoringAdmission.predictedMajorScore2026) : null;
  const admissionProbability = calculateAdmissionProbability(input, scoringAdmission);
  const bucket = classifyByProbability(admissionProbability);
  const riskScore = Math.round(admissionProbability * 0.5);
  const planScore = Math.min(18, Math.round(activePlan * 1.4));
  const genderScore = major.genderFit?.[input.gender] ?? major.genderFit?.unknown ?? 4;
  const totalScore = riskScore + planScore + genderScore;

  return {
    ...major,
    activeAdmission2025: activeAdmission,
    activeAdmissionHistory,
    activePlan2026: activePlan,
    officialCode: activeCode,
    activeGroupLabel: groupLabel(major, input.group),
    avgRank: scoringAdmission?.targetRank2026 ?? null,
    latestRank: scoringAdmission?.targetRank2026 ?? null,
    status: scoringAdmission?.status ?? 'success',
    isAboveUgLine: scoringAdmission?.isAboveUgLine ?? false,
    is_above_ug_line: scoringAdmission?.isAboveUgLine ?? false,
    major_name: major.name,
    schoolLineRank2025: scoringAdmission?.schoolLineRank2025 ?? null,
    school_line_rank_2025: scoringAdmission?.schoolLineRank2025 ?? null,
    majorRank2025: scoringAdmission?.majorRank2025 ?? null,
    major_rank_2025: scoringAdmission?.majorRank2025 ?? null,
    majorScore2025: scoringAdmission?.majorScore2025 ?? null,
    rankGap2025: scoringAdmission?.rankGap2025 ?? null,
    rank_gap_2025: scoringAdmission?.rankGap2025 ?? null,
    planBaseline: scoringAdmission?.planBaseline ?? null,
    plan_baseline: scoringAdmission?.planBaseline ?? null,
    planChange: scoringAdmission?.planChange ?? 0,
    plan_change: scoringAdmission?.planChange ?? 0,
    predictedMajorRank2025: scoringAdmission?.majorRank2025 ?? null,
    predictedMajorScore2025: scoringAdmission?.majorScore2025 ?? null,
    predictedMajorScore2026: scoringAdmission?.predictedMajorScore2026 ?? null,
    predicted_major_score_2026: scoringAdmission?.predictedMajorScore2026 ?? null,
    targetRank2026: scoringAdmission?.targetRank2026 ?? null,
    targetMajorRank2026: scoringAdmission?.targetRank2026 ?? null,
    target_major_rank_2026: scoringAdmission?.targetRank2026 ?? null,
    finalDeltaRank: scoringAdmission?.finalDeltaRank ?? null,
    final_delta_rank: scoringAdmission?.finalDeltaRank ?? null,
    admissionProbability2026: admissionProbability,
    admission_probability_2026: admissionProbability,
    riskLevel: bucket,
    risk_level: bucket,
    predictionBasis: scoringAdmission?.predictionBasis ?? { source: 'unavailable' },
    gap,
    scoreGap,
    bucket,
    totalScore,
    admissionProbability,
    admissionProbabilityLabel: `${admissionProbability.toFixed(2)}%`,
    admissionChance: chanceLabel(bucket, hasAdmissionRank),
    reasons: buildReasons(major, input, bucket, gap, scoreGap, activePlan, activeAdmission, activeCode, hasAdmissionRank, scoringAdmission),
  };
}

function resolveScoringAdmission(major, admission, input, admissionHistory, activePlan) {
  if (!admission) return {};
  const minScore = parseFiniteNumber(admission.minScore);
  const minRank = parseFiniteNumber(admission.minRank);
  const fallbackMinScore = parseFiniteNumber(admission.fallbackMinScore);
  const fallbackMinRank = parseFiniteNumber(admission.fallbackMinRank);
  let schoolLineRank2025 = parseFiniteNumber(admission.schoolLineRank2025)
    ?? parseFiniteNumber(admission.school_line_rank_2025)
    ?? fallbackMinRank
    ?? getAdmissionHistoryRecord(admissionHistory, 2025)?.minRank
    ?? null;
  const schoolLineScore2025 = parseFiniteNumber(admission.schoolLineScore2025)
    ?? parseFiniteNumber(admission.school_line_score_2025)
    ?? fallbackMinScore
    ?? getAdmissionHistoryRecord(admissionHistory, 2025)?.minScore
    ?? null;
  const majorRankResult = resolveMajorRank2025({
    minRank,
    minScore,
    input,
    admission2024: major.admission2024?.[input.group],
    admission2023: major.admission2023?.[input.group],
    schoolLineRank2025,
    schoolLineScore2025,
    admissionHistory,
  });
  const majorRank2025 = majorRankResult.majorRank2025;
  schoolLineRank2025 = schoolLineRank2025 ?? majorRank2025;
  let majorScore2025 = minScore ?? (
    Number.isFinite(majorRank2025)
      ? estimateScoreFromRank({
        province: input.province,
        rank: majorRank2025,
        subject: input.segmentSubject,
        segmentsByProvince: input.scoreSegments2025,
      })
      : null
  );
  majorScore2025 = applyConservativeScoreFromHistoricalLine(majorScore2025, majorRankResult, schoolLineScore2025);
  const controlLine = input.vocControlLine2026 ?? parseFiniteNumber(admission.controlLine);
  const isBelowVocLine = Number.isFinite(controlLine) && input.score < controlLine;
  const isAboveUgLine = Number.isFinite(input.undergraduateLine) && input.score >= input.undergraduateLine;

  if (!Number.isFinite(majorRank2025) || !Number.isFinite(schoolLineRank2025)) {
    return {
      minScore: minScore ?? majorScore2025 ?? null,
      minRank,
      majorRank2025: majorRank2025 ?? null,
      majorScore2025: majorScore2025 ?? null,
      schoolLineRank2025,
      schoolLineScore2025,
      planBaseline: resolvePlanBaseline(major, input.group, activePlan),
      planChange: 0,
      targetRank2026: null,
      finalDeltaRank: null,
      controlLine,
      undergraduateLine: input.undergraduateLine,
      isAboveUgLine,
      status: isBelowVocLine ? '未过专科线' : '数据不足',
      predictionBasis: { source: 'insufficient-2025-major-data' },
    };
  }

  const rankGap2025 = schoolLineRank2025 - majorRank2025;
  const targetBase = Number.isFinite(input.predictedSchoolRank2026)
    ? input.predictedSchoolRank2026 - rankGap2025
    : schoolLineRank2025 - rankGap2025;
  const planBaseline = resolvePlanBaseline(major, input.group, activePlan);
  const planDiff = activePlan - planBaseline;
  const targetRank2026 = Math.round(targetBase + planDiff * input.gamma);
  let predictedMajorScore2026 = estimateScoreFromRank({
    province: input.province,
    rank: targetRank2026,
    subject: input.segmentSubject,
    segmentsByProvince: input.scoreSegments2026,
  });
  predictedMajorScore2026 = applyConservativeScoreFromHistoricalLine(predictedMajorScore2026, majorRankResult, schoolLineScore2025);
  const finalDeltaRank = Number.isFinite(targetRank2026) ? targetRank2026 - input.rank : null;

  return {
    minScore: minScore ?? majorScore2025 ?? fallbackMinScore,
    minRank: minRank ?? majorRank2025 ?? fallbackMinRank,
    majorRank2025,
    majorScore2025,
    schoolLineRank2025,
    schoolLineScore2025,
    rankGap2025,
    planBaseline,
    planChange: planDiff,
    targetRank2026,
    predictedMajorScore2026,
    finalDeltaRank,
    controlLine,
    undergraduateLine: input.undergraduateLine,
    isAboveUgLine,
    status: isBelowVocLine ? '未过专科线' : 'success',
    predictionBasis: {
      source: majorRankResult.source,
      targetBase,
      schoolLineScore2025,
      schoolLineRank2024: majorRankResult.schoolLineRank2024 ?? null,
      schoolLineScore2024: majorRankResult.schoolLineScore2024 ?? null,
      majorRank2024: majorRankResult.majorRank2024 ?? null,
      majorScore2024: majorRankResult.majorScore2024 ?? null,
      deltaRankPro2024: majorRankResult.deltaRankPro2024 ?? null,
      schoolLineRank2023: majorRankResult.schoolLineRank2023 ?? null,
      schoolLineScore2023: majorRankResult.schoolLineScore2023 ?? null,
      majorRank2023: majorRankResult.majorRank2023 ?? null,
      majorScore2023: majorRankResult.majorScore2023 ?? null,
      deltaRankPro2023: majorRankResult.deltaRankPro2023 ?? null,
    },
  };
}

function resolveMajorRank2025(minRank, minScore, input) {
  if (arguments.length === 1 && typeof minRank === 'object') {
    const options = minRank;
    if (Number.isFinite(options.minRank)) {
      return { majorRank2025: options.minRank, source: 'actual-2025-major-line' };
    }
    if (Number.isFinite(options.minScore)) {
      return {
        majorRank2025: estimateRankFromScore({
          province: options.input.province,
          score: options.minScore,
          subject: options.input.segmentSubject,
          segmentsByProvince: options.input.scoreSegments2025,
        }),
        source: 'estimated-2025-major-rank-from-score',
      };
    }

    const fromHistoricalLine = resolveMajorRank2025FromHistoricalLine(options);
    if (fromHistoricalLine) return fromHistoricalLine;

    if (Number.isFinite(options.schoolLineRank2025)) {
      return {
        majorRank2025: options.schoolLineRank2025,
        source: 'estimated-2025-major-line-from-2025-school-line',
        schoolLineFallback: true,
      };
    }

    return { majorRank2025: null, source: 'insufficient-2025-major-data' };
  }

  if (Number.isFinite(minRank)) {
    return { majorRank2025: minRank, source: 'actual-2025-major-line' };
  }
  if (Number.isFinite(minScore)) {
    return {
      majorRank2025: estimateRankFromScore({
        province: input.province,
        score: minScore,
        subject: input.segmentSubject,
        segmentsByProvince: input.scoreSegments2025,
      }),
      source: 'estimated-2025-major-rank-from-score',
    };
  }
  return { majorRank2025: null, source: 'insufficient-2025-major-data' };
}

function resolveMajorRank2025FromHistoricalLine(options) {
  for (const year of [2024, 2023]) {
    const result = resolveMajorRank2025FromHistoricalYear(options, year);
    if (result) return result;
  }
  return null;
}

function resolveMajorRank2025FromHistoricalYear(options, year) {
  const admission = options[`admission${year}`];
  if (!admission || !Number.isFinite(options.schoolLineRank2025)) return null;

  const schoolLineRank = parseFiniteNumber(admission.schoolLineRank)
    ?? parseFiniteNumber(admission.school_line_rank)
    ?? parseFiniteNumber(admission[`schoolLineRank${year}`])
    ?? parseFiniteNumber(admission[`school_line_rank_${year}`])
    ?? getAdmissionHistoryRecord(options.admissionHistory, year)?.minRank
    ?? null;
  const schoolLineScore = parseFiniteNumber(admission.schoolLineScore)
    ?? parseFiniteNumber(admission.school_line_score)
    ?? parseFiniteNumber(admission[`schoolLineScore${year}`])
    ?? parseFiniteNumber(admission[`school_line_score_${year}`])
    ?? getAdmissionHistoryRecord(options.admissionHistory, year)?.minScore
    ?? null;
  const majorScore = parseFiniteNumber(admission.minScore);
  const historicalSegments = options.input[`scoreSegments${year}`];
  const majorRank = parseFiniteNumber(admission.minRank)
    ?? (
      Number.isFinite(majorScore) && historicalSegments
        ? estimateRankFromScore({
          province: options.input.province,
          score: majorScore,
          subject: options.input.segmentSubject,
          segmentsByProvince: historicalSegments,
        })
        : null
    );

  if (!Number.isFinite(schoolLineRank) || !Number.isFinite(majorRank)) return null;

  const deltaRankPro = schoolLineRank - majorRank;
  const predictedMajorRank2025 = Math.round(options.schoolLineRank2025 - deltaRankPro);
  return {
    majorRank2025: predictedMajorRank2025,
    source: `estimated-2025-major-line-from-${year}-major-line`,
    historicalYear: year,
    historicalMajorScore: majorScore,
    historicalSchoolLineScore: schoolLineScore,
    [`schoolLineRank${year}`]: schoolLineRank,
    [`schoolLineScore${year}`]: schoolLineScore,
    [`majorRank${year}`]: majorRank,
    [`majorScore${year}`]: majorScore,
    [`deltaRankPro${year}`]: deltaRankPro,
  };
}

function applyConservativeScoreFromHistoricalLine(score, majorRankResult, schoolLineScore2025) {
  if (majorRankResult?.source === 'estimated-2025-major-line-from-2025-school-line') {
    if (!Number.isFinite(schoolLineScore2025)) return score;
    if (!Number.isFinite(score)) return schoolLineScore2025;
    return Math.max(score, schoolLineScore2025);
  }
  if (!majorRankResult?.source?.startsWith('estimated-2025-major-line-from-')) return score;
  if (!Number.isFinite(schoolLineScore2025)
    || !Number.isFinite(majorRankResult.historicalMajorScore)
    || !Number.isFinite(majorRankResult.historicalSchoolLineScore)) {
    return score;
  }

  const historicalScoreGap = majorRankResult.historicalMajorScore - majorRankResult.historicalSchoolLineScore;
  const conservativeScore = Math.round(schoolLineScore2025 + historicalScoreGap);
  if (!Number.isFinite(score)) return conservativeScore;
  return Math.max(score, conservativeScore);
}

function getAdmissionHistoryRecord(admissionHistory, year) {
  return admissionHistory.find((item) => item.year === year && Number.isFinite(parseFiniteNumber(item.minRank))) ?? null;
}

function resolvePlanBaseline(major, group, activePlan) {
  return parseFiniteNumber(readGroupValue(major.plan2025, group))
    ?? parseFiniteNumber(readGroupValue(major.plan2024, group))
    ?? activePlan;
}

function readGroupValue(value, group) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object' && !Array.isArray(value)) return value[group];
  return value;
}

function parseFiniteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function getAdmissionHistory(province, group) {
  return PROVINCE_ADMISSION_HISTORY[province]?.[group] ?? [];
}

function groupLabel(major, group) {
  if (major.province === '山东') return '综合改革';
  return group === 'history' ? '历史类' : '物理类';
}

function classifyByRank(gap, referenceRank) {
  const ratio = gap / referenceRank;
  if (ratio < -0.18) return '保';
  if (ratio <= 0.08) return '稳';
  if (ratio <= 0.22) return '冲';
  return '冲';
}

function classifyByScoreAndRank(scoreGap, rankGap, referenceScore, referenceRank) {
  if (Number.isFinite(scoreGap) && Number.isFinite(referenceScore)) {
    const scoreRatio = scoreGap / Math.max(referenceScore, 1);
    if (scoreGap < -80 || scoreRatio < -0.18) return '冲';
    if (scoreGap < -20) return '冲';
  }

  const rankBucket = classifyByRank(rankGap, referenceRank);
  if (!Number.isFinite(scoreGap)) return rankBucket;
  if (scoreGap < 0 && rankBucket === '保') return '稳';
  if (scoreGap < 0) return '冲';
  return rankBucket;
}

function classifyByPlan(plan) {
  if (plan <= 3) return '冲';
  if (plan <= 7) return '稳';
  return '保';
}

function scoreRisk(bucket, gap, referenceRank, scoreGap = 0) {
  const distance = Math.abs(gap / referenceRank);
  const scorePenalty = Number.isFinite(scoreGap) && scoreGap < 0 ? Math.min(28, Math.abs(scoreGap) * 0.35) : 0;
  if (bucket === '保') return 45 - Math.min(12, distance * 30) - scorePenalty;
  if (bucket === '稳') return 42 - Math.min(10, distance * 40) - scorePenalty;
  if (bucket === '冲') return 30 - Math.min(12, distance * 30) - scorePenalty;
  return 0;
}

function scorePlanOnlyRisk(bucket) {
  return { 保: 36, 稳: 32, 冲: 26 }[bucket] ?? 0;
}

function calculateAdmissionProbability(input, scoringAdmission) {
  const controlLine = parseFiniteNumber(scoringAdmission?.controlLine);
  if (Number.isFinite(controlLine) && input.score < controlLine) return 0;
  if (!Number.isFinite(scoringAdmission?.finalDeltaRank)) return 0;

  const rankProbability = 100 / (1 + Math.exp(-input.kSmooth * scoringAdmission.finalDeltaRank));
  const scoreProbability = calculateScoreLineProbability(input.score, scoringAdmission.majorScore2025);
  const probability = Number.isFinite(scoreProbability)
    ? Math.min(rankProbability, scoreProbability)
    : rankProbability;
  return roundPercent(probability);
}

function classifyByProbability(probability) {
  if (probability >= 80) return '保';
  if (probability >= 40) return '稳';
  return '冲';
}

function calculateScoreLineProbability(userScore, majorScore2025) {
  if (!Number.isFinite(userScore) || !Number.isFinite(majorScore2025) || userScore >= majorScore2025) return null;
  const scoreDelta = userScore - majorScore2025;
  return 100 / (1 + Math.exp(-0.08 * scoreDelta));
}

function calculateScoreAdjustment(scoreGap, referenceScore) {
  if (!Number.isFinite(scoreGap) || !Number.isFinite(referenceScore) || referenceScore <= 0) return 0;
  if (scoreGap < -120) return -90;
  if (scoreGap < -80) return -75;
  if (scoreGap < -50) return -58;
  if (scoreGap < -20) return -38;
  if (scoreGap < 0) return -18;
  return Math.min(12, scoreGap * 0.6);
}

function clampPercent(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function roundPercent(value) {
  return Math.round(value * 100) / 100;
}

function chanceLabel(bucket, hasAdmissionRank) {
  if (!hasAdmissionRank) {
    return {
      冲: '该省暂无历史专业位次，计划数偏少，建议人工复核',
      稳: '该省暂无历史专业位次，按计划数列为中位选择',
      保: '该省暂无历史专业位次，计划数较多，作为相对稳妥选择',
    }[bucket];
  }
  return {
    冲: '录取有挑战，适合放在前序志愿试探',
    稳: '匹配度较高，适合重点考虑',
    保: '录取余量较明显，适合兜底配置',
  }[bucket];
}

function buildReasons(major, input, bucket, gap, scoreGap, activePlan, activeAdmission, activeCode, hasAdmissionRank, scoringAdmission) {
  const reasons = [];
  const controlLine = parseFiniteNumber(scoringAdmission?.controlLine);
  if (Number.isFinite(controlLine) && input.score < controlLine) {
    reasons.push(`考生分数低于专科省控线 ${controlLine} 分，录取概率按规则直接置为 0`);
  }
  if (Number.isFinite(scoringAdmission?.undergraduateLine) && input.score > scoringAdmission.undergraduateLine) {
    reasons.push(`考生分数高于本科线 ${scoringAdmission.undergraduateLine} 分，本页仍按专科专业逻辑测算`);
  }
  if (hasAdmissionRank) {
    const absGap = Math.abs(Math.round(gap));
    if (Number.isFinite(scoreGap) && scoreGap < 0) {
      reasons.push(`考生分数低于拟合专业分约 ${Math.abs(Math.round(scoreGap))} 分，概率已按位次模型测算`);
    }
    if (bucket === '冲') reasons.push(`考生位次与 2026 目标位次相差约 ${absGap} 名，属于可冲范围`);
    if (bucket === '稳') reasons.push(`考生位次与 2026 目标位次相差约 ${absGap} 名，匹配度较稳`);
    if (bucket === '保') reasons.push(`考生位次优于 2026 目标位次约 ${absGap} 名，保底余量较好`);
    if (scoringAdmission?.predictionBasis?.source === 'actual-2025-major-line') {
      reasons.push('优先采用真实 2025 专业录取线作为专业基准');
    }
    if (scoringAdmission?.predictionBasis?.source === 'estimated-2025-major-rank-from-score') {
      reasons.push('2025 专业位次缺失，已用 2025 专业分数和 2025 一分一段表反推专业位次');
    }
    if (scoringAdmission?.predictionBasis?.source === 'insufficient-2025-major-data') {
      reasons.push('缺少 2025 专业最低分和最低位次，暂不参与精准概率预测');
    }
  } else {
    reasons.push(`${major.province} 暂无本专业 2025 最低分和最低位次，标记为数据不足`);
  }
  if (!major.subjectRequirement?.length) reasons.push('选科不限，覆盖面较宽');
  if (major.subjectRequirement?.length) reasons.push(`选科要求满足：${major.subjectRequirement.join(' / ')}`);
  reasons.push(`2026 专业代码 ${activeCode || '待核'}，计划 ${activePlan} 人`);
  if (activeAdmission?.minScore) reasons.push(`2025 同组最低分 ${activeAdmission.minScore}，最低位次 ${activeAdmission.minRank}`);
  if (major.note) reasons.push(major.note);
  return reasons;
}
