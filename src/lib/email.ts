import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

function formatShortDate(date: Date): string {
  const clt = new Date(date.getTime() + 3 * 60 * 60 * 1000);
  return clt.toISOString().slice(0, 16).replace('T', ' ');
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface MatchForEmail {
  homeTeamName: string;
  awayTeamName: string;
  kickoffTime: Date;
  leagueName: string;
}

export interface ResultMatchForEmail {
  homeTeamName: string;
  awayTeamName: string;
  kickoffTime: Date;
  leagueName: string;
  resultHomeScore: number;
  resultAwayScore: number;
  predictionHomeScore: number | null;
  predictionAwayScore: number | null;
  pointsAwarded: number;
  scoringBreakdown: { ruleName: string; pointsAwarded: number; matched: boolean }[] | null;
}

export interface GroupLeaderboardEntry {
  userName: string;
  totalPoints: number;
}

export interface GroupLeaderboard {
  groupName: string;
  entries: GroupLeaderboardEntry[];
}

// ─── New Matches Email ────────────────────────────────────────────────────────

export async function sendNewMatchesEmail(to: string | null | undefined, matches: MatchForEmail[]): Promise<void> {
  if (!to) return;
  if (!matches.length) return;

  // Group by league, sorted by kickoff ascending within each league
  const grouped = new Map<string, MatchForEmail[]>();
  for (const m of [...matches].sort((a, b) => a.kickoffTime.getTime() - b.kickoffTime.getTime())) {
    const list = grouped.get(m.leagueName) ?? [];
    list.push(m);
    grouped.set(m.leagueName, list);
  }

  const leagueBlocks = [...grouped.entries()]
    .map(([league, ms]) => {
      const rows = ms
        .map(
          m => `
          <tr>
            <td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;">${formatShortDate(m.kickoffTime)}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;font-weight:500;">${m.homeTeamName}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;text-align:center;color:#888;">vs</td>
            <td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;font-weight:500;">${m.awayTeamName}</td>
          </tr>`
        )
        .join('');

      return `
        <div style="margin-bottom:24px;">
          <h3 style="margin:0 0 8px;font-size:15px;color:#1a1a1a;background:#f5f5f5;padding:8px 12px;border-radius:6px;">${league}</h3>
          <table style="width:100%;border-collapse:collapse;font-size:14px;">
            <thead>
              <tr style="color:#888;font-size:12px;">
                <th style="padding:6px 12px;text-align:left;font-weight:500;">Date (CLT)</th>
                <th style="padding:6px 12px;text-align:left;font-weight:500;">Home</th>
                <th style="padding:6px 12px;"></th>
                <th style="padding:6px 12px;text-align:left;font-weight:500;">Away</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    })
    .join('');

  const html = `
    <div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#22c55e;padding:20px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;color:#fff;font-size:20px;">New Matches This Week</h2>
        <p style="margin:4px 0 0;color:rgba(255,255,255,0.85);font-size:13px;">${matches.length} match${matches.length > 1 ? 'es' : ''} added — submit your predictions!</p>
      </div>
      <div style="padding:24px;border:1px solid #e5e5e5;border-top:none;border-radius:0 0 8px 8px;">
        ${leagueBlocks}
        <div style="margin-top:16px;text-align:center;">
          <a href="${process.env.NEXTAUTH_URL}/slip" style="display:inline-block;background:#22c55e;color:#fff;text-decoration:none;padding:10px 24px;border-radius:6px;font-weight:600;font-size:14px;">Fill Your Matchday Slip &rarr;</a>
        </div>
      </div>
    </div>`;

  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to,
    subject: `${matches.length} new match${matches.length > 1 ? 'es' : ''} added — place your predictions!`,
    html,
  });
}

// ─── Results Email ────────────────────────────────────────────────────────────

export async function sendResultsEmail(to: string | null | undefined, matches: ResultMatchForEmail[], groupLeaderboards: GroupLeaderboard[] = []): Promise<void> {
  if (!to) return;
  if (!matches.length) return;

  const totalPoints = matches.reduce((sum, m) => sum + m.pointsAwarded, 0);

  // Group by league, sorted by kickoff ascending
  const grouped = new Map<string, ResultMatchForEmail[]>();
  for (const m of [...matches].sort((a, b) => a.kickoffTime.getTime() - b.kickoffTime.getTime())) {
    const list = grouped.get(m.leagueName) ?? [];
    list.push(m);
    grouped.set(m.leagueName, list);
  }

  const leagueBlocks = [...grouped.entries()]
    .map(([league, ms]) => {
      const rows = ms
        .map(m => {
          const hasPrediction = m.predictionHomeScore !== null && m.predictionAwayScore !== null;
          const predStr = hasPrediction ? `${m.predictionHomeScore} – ${m.predictionAwayScore}` : '<em style="color:#aaa;">no prediction</em>';
          const resultStr = `${m.resultHomeScore} – ${m.resultAwayScore}`;
          const pointsBadge = hasPrediction
            ? `<span style="display:inline-block;background:${m.pointsAwarded > 0 ? '#22c55e' : '#e5e7eb'};color:${m.pointsAwarded > 0 ? '#fff' : '#555'};border-radius:999px;padding:2px 10px;font-size:12px;font-weight:600;">${m.pointsAwarded} pt${m.pointsAwarded !== 1 ? 's' : ''}</span>`
            : `<span style="display:inline-block;background:#e5e7eb;color:#555;border-radius:999px;padding:2px 10px;font-size:12px;">—</span>`;

          const breakdownStr = m.scoringBreakdown
            ? m.scoringBreakdown
                .filter(r => r.matched)
                .map(r => `<span style="font-size:11px;color:#22c55e;">✓ ${r.ruleName} (+${r.pointsAwarded})</span>`)
                .join('&nbsp;&nbsp;') || '<span style="font-size:11px;color:#aaa;">no rules matched</span>'
            : '';

          return `
          <tr>
            <td style="padding:10px 12px;border-bottom:1px solid #f0f0f0;font-size:13px;">${formatShortDate(m.kickoffTime)}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #f0f0f0;font-size:13px;font-weight:500;">${m.homeTeamName} vs ${m.awayTeamName}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #f0f0f0;font-size:13px;font-weight:600;">${resultStr}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #f0f0f0;font-size:13px;">${predStr}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #f0f0f0;">${pointsBadge}<br/><div style="margin-top:4px;">${breakdownStr}</div></td>
          </tr>`;
        })
        .join('');

      return `
        <div style="margin-bottom:24px;">
          <h3 style="margin:0 0 8px;font-size:15px;color:#1a1a1a;background:#f5f5f5;padding:8px 12px;border-radius:6px;">${league}</h3>
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr style="color:#888;font-size:11px;">
                <th style="padding:6px 12px;text-align:left;font-weight:500;">Date (CLT)</th>
                <th style="padding:6px 12px;text-align:left;font-weight:500;">Match</th>
                <th style="padding:6px 12px;text-align:left;font-weight:500;">Result</th>
                <th style="padding:6px 12px;text-align:left;font-weight:500;">Your Prediction</th>
                <th style="padding:6px 12px;text-align:left;font-weight:500;">Score</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    })
    .join('');

  const leaderboardBlocks = groupLeaderboards.map(({ groupName, entries }) => {
    const rows = entries.map((e, i) => {
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
      return `
        <tr style="background:${i % 2 === 0 ? '#fff' : '#f9f9f9'};">
          <td style="padding:8px 12px;font-size:13px;width:32px;">${medal}</td>
          <td style="padding:8px 12px;font-size:13px;font-weight:500;">${e.userName}</td>
          <td style="padding:8px 12px;font-size:13px;text-align:right;font-weight:600;">${e.totalPoints} pts</td>
        </tr>`;
    }).join('');
    return `
      <div style="margin-bottom:20px;">
        <h3 style="margin:0 0 8px;font-size:15px;color:#1a1a1a;background:#f5f5f5;padding:8px 12px;border-radius:6px;">${groupName}</h3>
        <table style="width:100%;border-collapse:collapse;border:1px solid #e5e5e5;border-radius:6px;overflow:hidden;">
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }).join('');

  const html = `
    <div style="font-family:sans-serif;max-width:680px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#3b82f6;padding:20px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;color:#fff;font-size:20px;">Match Results & Your Scores</h2>
        <p style="margin:4px 0 0;color:rgba(255,255,255,0.85);font-size:13px;">${matches.length} match${matches.length > 1 ? 'es' : ''} scored &mdash; you earned <strong>${totalPoints} point${totalPoints !== 1 ? 's' : ''}</strong> total</p>
      </div>
      <div style="padding:24px;border:1px solid #e5e5e5;border-top:none;border-radius:0 0 8px 8px;">
        ${leagueBlocks}
        <div style="margin-top:16px;padding:12px 16px;background:#f0fdf4;border-radius:6px;border-left:4px solid #22c55e;">
          <strong>Total points earned this round: ${totalPoints}</strong>
        </div>
        ${leaderboardBlocks.length ? `
        <div style="margin-top:24px;">
          <h2 style="margin:0 0 16px;font-size:17px;color:#1a1a1a;">Leaderboard</h2>
          ${leaderboardBlocks}
        </div>` : ''}
        <div style="margin-top:16px;text-align:center;">
          <a href="${process.env.NEXTAUTH_URL}/predictions" style="display:inline-block;background:#3b82f6;color:#fff;text-decoration:none;padding:10px 24px;border-radius:6px;font-weight:600;font-size:14px;">View My Picks &rarr;</a>
        </div>
      </div>
    </div>`;

  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to,
    subject: `Results in — you earned ${totalPoints} point${totalPoints !== 1 ? 's' : ''}!`,
    html,
  });
}

// ─── Prediction Reminder Email ───────────────────────────────────────────────

export interface UnpredictedMatch {
  homeTeamName: string;
  awayTeamName: string;
  kickoffTime: Date;
  leagueName: string;
}

function buildReminderLeagueBlocks(matches: UnpredictedMatch[]): string {
  const grouped = new Map<string, UnpredictedMatch[]>();
  for (const m of [...matches].sort((a, b) => a.kickoffTime.getTime() - b.kickoffTime.getTime())) {
    const list = grouped.get(m.leagueName) ?? [];
    list.push(m);
    grouped.set(m.leagueName, list);
  }

  return [...grouped.entries()]
    .map(([league, ms]) => {
      const rows = ms
        .map(
          m => `
          <tr>
            <td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;">${formatShortDate(m.kickoffTime)}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;font-weight:500;">${m.homeTeamName}</td>
            <td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;text-align:center;color:#888;">vs</td>
            <td style="padding:8px 12px;border-bottom:1px solid #f0f0f0;font-weight:500;">${m.awayTeamName}</td>
          </tr>`,
        )
        .join('');

      return `
        <div style="margin-bottom:24px;">
          <h3 style="margin:0 0 8px;font-size:15px;color:#1a1a1a;background:#f5f5f5;padding:8px 12px;border-radius:6px;">${league}</h3>
          <table style="width:100%;border-collapse:collapse;font-size:14px;">
            <thead>
              <tr style="color:#888;font-size:12px;">
                <th style="padding:6px 12px;text-align:left;font-weight:500;">Date (CLT)</th>
                <th style="padding:6px 12px;text-align:left;font-weight:500;">Home</th>
                <th style="padding:6px 12px;"></th>
                <th style="padding:6px 12px;text-align:left;font-weight:500;">Away</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;
    })
    .join('');
}

export async function sendPredictionReminderEmail(
  to: string,
  matches: UnpredictedMatch[],
): Promise<void> {
  if (!matches.length) return;

  const html = `
    <div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#f59e0b;padding:20px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;color:#fff;font-size:20px;">Don't forget to predict!</h2>
        <p style="margin:4px 0 0;color:rgba(255,255,255,0.9);font-size:13px;">You still have ${matches.length} match${matches.length > 1 ? 'es' : ''} without a prediction this week.</p>
      </div>
      <div style="padding:24px;border:1px solid #e5e5e5;border-top:none;border-radius:0 0 8px 8px;">
        ${buildReminderLeagueBlocks(matches)}
        <div style="margin-top:16px;text-align:center;">
          <a href="${process.env.NEXTAUTH_URL}/slip" style="display:inline-block;background:#f59e0b;color:#fff;text-decoration:none;padding:10px 24px;border-radius:6px;font-weight:600;font-size:14px;">Submit Predictions &rarr;</a>
        </div>
      </div>
    </div>`;

  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to,
    subject: `Reminder: ${matches.length} match${matches.length > 1 ? 'es' : ''} still waiting for your prediction!`,
    html,
  });
}

export async function sendDailyReminderEmail(
  to: string,
  matches: UnpredictedMatch[],
): Promise<void> {
  if (!matches.length) return;

  const html = `
    <div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#ef4444;padding:20px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;color:#fff;font-size:20px;">Matches today — no prediction yet!</h2>
        <p style="margin:4px 0 0;color:rgba(255,255,255,0.9);font-size:13px;">${matches.length} match${matches.length > 1 ? 'es kick' : ' kicks'} off today and you haven't predicted ${matches.length > 1 ? 'them' : 'it'} yet.</p>
      </div>
      <div style="padding:24px;border:1px solid #e5e5e5;border-top:none;border-radius:0 0 8px 8px;">
        ${buildReminderLeagueBlocks(matches)}
        <div style="margin-top:4px;margin-bottom:20px;padding:10px 14px;background:#fef2f2;border-radius:6px;border-left:4px solid #ef4444;font-size:13px;color:#7f1d1d;">
          Predictions lock at kickoff — submit before the whistle!
        </div>
        <div style="text-align:center;">
          <a href="${process.env.NEXTAUTH_URL}/slip" style="display:inline-block;background:#ef4444;color:#fff;text-decoration:none;padding:10px 24px;border-radius:6px;font-weight:600;font-size:14px;">Predict Now &rarr;</a>
        </div>
      </div>
    </div>`;

  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to,
    subject: `Today's matches — predict before kickoff!`,
    html,
  });
}

// ─── Kickoff Reminder Email ────────────────────────────────────────────────────

export async function sendKickoffReminderEmail(to: string | null | undefined, match: MatchForEmail, kind: 'before' | 'kickoff' = 'before'): Promise<void> {
  if (!to) return;

  const heading = kind === 'kickoff' ? 'Kickoff is now!' : 'Kickoff in 60 minutes!';
  const subject = kind === 'kickoff' ? `Kickoff now: ${match.homeTeamName} vs ${match.awayTeamName}` : `Kickoff in 60 min: ${match.homeTeamName} vs ${match.awayTeamName}`;

  const html = `
    <div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#3b82f6;padding:20px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;color:#fff;font-size:20px;">${heading}</h2>
        <p style="margin:4px 0 0;color:rgba(255,255,255,0.9);font-size:13px;">${match.leagueName} &middot; ${formatShortDate(match.kickoffTime)} CLT</p>
      </div>
      <div style="padding:24px;border:1px solid #e5e5e5;border-top:none;border-radius:0 0 8px 8px;">
        <div style="text-align:center;font-size:18px;font-weight:600;margin-bottom:16px;">
          ${match.homeTeamName} <span style="color:#888;font-weight:400;">vs</span> ${match.awayTeamName}
        </div>
        <div style="margin-bottom:20px;padding:10px 14px;background:#eff6ff;border-radius:6px;border-left:4px solid #3b82f6;font-size:13px;color:#1e3a8a;">
          ${kind === 'kickoff' ? 'The match is starting now.' : 'Predictions lock at kickoff — last chance to submit or double-check yours!'}
        </div>
        <div style="text-align:center;">
          <a href="${process.env.NEXTAUTH_URL}/slip" style="display:inline-block;background:#3b82f6;color:#fff;text-decoration:none;padding:10px 24px;border-radius:6px;font-weight:600;font-size:14px;">Fill Your Matchday Slip &rarr;</a>
        </div>
      </div>
    </div>`;

  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to,
    subject,
    html,
  });
}

// ─── Result Correction Email ──────────────────────────────────────────────────

export async function sendResultCorrectionEmail(
  to: string | null | undefined,
  match: ResultMatchForEmail,
  groupLeaderboards: GroupLeaderboard[] = [],
): Promise<void> {
  if (!to) return;

  const hasPrediction = match.predictionHomeScore !== null && match.predictionAwayScore !== null;
  const predStr = hasPrediction
    ? `${match.predictionHomeScore} – ${match.predictionAwayScore}`
    : '<em style="color:#aaa;">no prediction</em>';
  const resultStr = `${match.resultHomeScore} – ${match.resultAwayScore}`;

  const pointsBadge = hasPrediction
    ? `<span style="display:inline-block;background:${match.pointsAwarded > 0 ? '#22c55e' : '#e5e7eb'};color:${match.pointsAwarded > 0 ? '#fff' : '#555'};border-radius:999px;padding:2px 10px;font-size:12px;font-weight:600;">${match.pointsAwarded} pt${match.pointsAwarded !== 1 ? 's' : ''}</span>`
    : `<span style="display:inline-block;background:#e5e7eb;color:#555;border-radius:999px;padding:2px 10px;font-size:12px;">—</span>`;

  const breakdownStr = match.scoringBreakdown
    ? match.scoringBreakdown
        .filter(r => r.matched)
        .map(r => `<span style="font-size:11px;color:#22c55e;">✓ ${r.ruleName} (+${r.pointsAwarded})</span>`)
        .join('&nbsp;&nbsp;') || '<span style="font-size:11px;color:#aaa;">no rules matched</span>'
    : '';

  const leaderboardBlocks = groupLeaderboards.map(({ groupName, entries }) => {
    const rows = entries.map((e, i) => {
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
      return `
        <tr style="background:${i % 2 === 0 ? '#fff' : '#f9f9f9'};">
          <td style="padding:8px 12px;font-size:13px;width:32px;">${medal}</td>
          <td style="padding:8px 12px;font-size:13px;font-weight:500;">${e.userName}</td>
          <td style="padding:8px 12px;font-size:13px;text-align:right;font-weight:600;">${e.totalPoints} pts</td>
        </tr>`;
    }).join('');
    return `
      <div style="margin-bottom:20px;">
        <h3 style="margin:0 0 8px;font-size:15px;color:#1a1a1a;background:#f5f5f5;padding:8px 12px;border-radius:6px;">${groupName}</h3>
        <table style="width:100%;border-collapse:collapse;border:1px solid #e5e5e5;border-radius:6px;overflow:hidden;">
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }).join('');

  const html = `
    <div style="font-family:sans-serif;max-width:600px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#f59e0b;padding:20px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;color:#fff;font-size:20px;">⚠️ Result Correction</h2>
        <p style="margin:4px 0 0;color:rgba(255,255,255,0.9);font-size:13px;">The result for <strong>${match.homeTeamName} vs ${match.awayTeamName}</strong> has been corrected — your prediction score has been updated.</p>
      </div>
      <div style="padding:24px;border:1px solid #e5e5e5;border-top:none;border-radius:0 0 8px 8px;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:20px;">
          <thead>
            <tr style="color:#888;font-size:12px;">
              <th style="padding:8px 12px;text-align:left;font-weight:500;">Match</th>
              <th style="padding:8px 12px;text-align:left;font-weight:500;">Corrected Result</th>
              <th style="padding:8px 12px;text-align:left;font-weight:500;">Your Prediction</th>
              <th style="padding:8px 12px;text-align:left;font-weight:500;">New Score</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="padding:10px 12px;border-bottom:1px solid #f0f0f0;font-weight:500;">${match.homeTeamName} vs ${match.awayTeamName}</td>
              <td style="padding:10px 12px;border-bottom:1px solid #f0f0f0;font-size:16px;font-weight:700;">${resultStr}</td>
              <td style="padding:10px 12px;border-bottom:1px solid #f0f0f0;">${predStr}</td>
              <td style="padding:10px 12px;border-bottom:1px solid #f0f0f0;">${pointsBadge}${breakdownStr ? `<br/><div style="margin-top:4px;">${breakdownStr}</div>` : ''}</td>
            </tr>
          </tbody>
        </table>
        ${leaderboardBlocks ? `
        <div style="margin-top:16px;">
          <h2 style="margin:0 0 16px;font-size:17px;color:#1a1a1a;">Updated Leaderboard</h2>
          ${leaderboardBlocks}
        </div>` : ''}
        <div style="margin-top:20px;text-align:center;">
          <a href="${process.env.NEXTAUTH_URL}/predictions" style="display:inline-block;background:#f59e0b;color:#fff;text-decoration:none;padding:10px 24px;border-radius:6px;font-weight:600;font-size:14px;">View My Picks &rarr;</a>
        </div>
      </div>
    </div>`;

  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to,
    subject: `⚠️ Result correction: ${match.homeTeamName} vs ${match.awayTeamName}`,
    html,
  });
}

// ─── Season End Announcement ─────────────────────────────────────────────────

export async function sendSeasonEndEmail(to: string, seasonName: string): Promise<void> {
  if (!to) return;
  const appUrl = process.env.NEXTAUTH_URL ?? '';

  const html = `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#f59e0b;padding:20px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;color:#fff;font-size:20px;">🏆 ${seasonName} is over!</h2>
        <p style="margin:6px 0 0;color:rgba(255,255,255,0.9);font-size:14px;">The season has ended — see who came out on top.</p>
      </div>
      <div style="padding:24px;border:1px solid #e5e5e5;border-top:none;border-radius:0 0 8px 8px;">
        <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#444;">
          Results are now final. Head over to the Seasons page to check the champions for each group and the overall winner.
        </p>
        <div style="text-align:center;">
          <a href="${appUrl}/seasons"
             style="display:inline-block;background:#f59e0b;color:#fff;text-decoration:none;padding:12px 28px;border-radius:6px;font-weight:600;font-size:15px;">
            View Season Results &rarr;
          </a>
        </div>
      </div>
    </div>`;

  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to,
    subject: `🏆 ${seasonName} has ended — see the champions!`,
    html,
  });
}

// ─── Champion Bonus Emails ────────────────────────────────────────────────────

function championBonusShell(headerBg: string, emoji: string, title: string, bodyHtml: string, ctaLabel = 'Open Champion Bonus'): string {
  const appUrl = process.env.NEXTAUTH_URL ?? '';
  return `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;color:#1a1a1a;">
      <div style="background:${headerBg};padding:20px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;color:#fff;font-size:20px;">${emoji} ${title}</h2>
      </div>
      <div style="padding:24px;border:1px solid #e5e5e5;border-top:none;border-radius:0 0 8px 8px;">
        ${bodyHtml}
        <div style="margin-top:20px;text-align:center;">
          <a href="${appUrl}/champion"
             style="display:inline-block;background:${headerBg};color:#fff;text-decoration:none;padding:12px 28px;border-radius:6px;font-weight:600;font-size:15px;">
            ${ctaLabel} &rarr;
          </a>
        </div>
      </div>
    </div>`;
}

export async function sendChampionBonusEnabledEmail(to: string | null | undefined, leagueName: string): Promise<void> {
  if (!to) return;
  const body = `
    <p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#444;">
      A new <strong>Champion Bonus</strong> mini-game is live for <strong>${leagueName}</strong>!
    </p>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#444;">
      Pick one team before the admin locks selections. Once locked, every game your champion plays doubles the stakes:
      <strong>Win 1 = 2 pts · Win 2 = 4 · Win 3 = 8 …</strong> — but draws and losses still double the next stake, so choose wisely.
    </p>`;
  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to,
    subject: `👑 Champion Bonus is live — pick your champion from ${leagueName}!`,
    html: championBonusShell('#a855f7', '👑', 'Champion Bonus is live!', body, 'Pick your champion'),
  });
}

export async function sendChampionBonusLockedEmail(to: string | null | undefined, leagueName: string): Promise<void> {
  if (!to) return;
  const body = `
    <p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#444;">
      Champion picks for <strong>${leagueName}</strong> are now <strong>locked</strong> — see who everyone chose!
    </p>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.5;color:#444;">
      Every game your champion plays from now on counts. Each win doubles your bonus.
    </p>`;
  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to,
    subject: `🔒 Champion picks are locked — see who everyone chose!`,
    html: championBonusShell('#6366f1', '🔒', 'Champion picks are locked', body, 'See the reveal'),
  });
}

export async function sendChampionBonusWinEmail(
  to: string | null | undefined,
  params: { teamName: string; points: number; nextWinPoints: number },
): Promise<void> {
  if (!to) return;
  const body = `
    <p style="margin:0 0 12px;font-size:16px;line-height:1.5;color:#1a1a1a;">
      <strong>${params.teamName} won!</strong> 🎉
    </p>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#444;">
      You earned <strong>+${params.points} Champion Bonus point${params.points !== 1 ? 's' : ''}</strong>.
      Your next win is worth <strong>${params.nextWinPoints} pts</strong>.
    </p>`;
  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to,
    subject: `👑 ${params.teamName} won — +${params.points} Champion Bonus points!`,
    html: championBonusShell('#16a34a', '👑', `${params.teamName} won!`, body, 'View your bonus'),
  });
}

export async function sendChampionBonusCancelledEmail(to: string | null | undefined): Promise<void> {
  if (!to) return;
  const body = `
    <p style="margin:0 0 12px;font-size:15px;line-height:1.5;color:#444;">
      The <strong>Champion Bonus</strong> mini-game has been cancelled. All bonus points have been removed from the leaderboard.
    </p>`;
  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to,
    subject: `Champion Bonus cancelled — bonus points removed`,
    html: championBonusShell('#ef4444', '⚠️', 'Champion Bonus cancelled', body, 'Open the app'),
  });
}

// ─── Match Channels ──────────────────────────────────────────────────────────

/** Channel and team names come from outside sources, so escape them. */
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export interface ChannelMatchItem {
  homeTeamName: string;
  awayTeamName: string;
  kickoffTime: Date;
  outcome: string;
  added: string[];
}

function channelsSection(matches: ChannelMatchItem[]): string {
  if (!matches.length) return '';
  const rows = [...matches]
    .sort((a, b) => a.kickoffTime.getTime() - b.kickoffTime.getTime())
    .map(m => {
      const added = m.added.length
        ? m.added.map(escapeHtml).join(', ')
        : `<em style="color:#aaa;">${m.outcome === 'replaced' ? 'no new channels' : `none (${escapeHtml(m.outcome)})`}</em>`;
      return `
        <tr>
          <td style="padding:7px 12px;border-bottom:1px solid #f0f0f0;font-size:13px;font-weight:500;">${escapeHtml(m.homeTeamName)} <span style="color:#aaa;font-weight:400;">vs</span> ${escapeHtml(m.awayTeamName)}<br><span style="font-size:11px;color:#888;font-weight:400;">${formatShortDate(m.kickoffTime)}</span></td>
          <td style="padding:7px 12px;border-bottom:1px solid #f0f0f0;font-size:12px;">${added}</td>
        </tr>`;
    })
    .join('');

  return `
    <div style="margin-top:20px;">
      <div style="font-size:13px;font-weight:600;color:#333;margin-bottom:8px;">Added TV channels</div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#f8f8f8;">
            <th style="padding:6px 12px;text-align:left;font-size:11px;color:#888;font-weight:500;">Match (CLT)</th>
            <th style="padding:6px 12px;text-align:left;font-size:11px;color:#888;font-weight:500;">Added channels</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

export async function sendMatchChannelsCronEmail(matches: ChannelMatchItem[]): Promise<void> {
  if (!matches.length) return;
  const total = matches.reduce((n, m) => n + m.added.length, 0);
  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to: 'ahmed.m.maamoun94@gmail.com',
    subject: `[Cron] match-channels — ${total} added for ${matches.length} match${matches.length !== 1 ? 'es' : ''}`,
    html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a;">${channelsSection(matches)}</div>`,
  });
}

// ─── Fetch-Matches Cron Email ─────────────────────────────────────────────────

export interface CronMatchItem {
  leagueName: string;
  homeTeamName: string;
  awayTeamName: string;
  kickoffTime: Date;
}

export interface ReminderOnlyMatchItem extends CronMatchItem {
  recipients: { name: string; email: string | null }[];
}

export async function sendFetchMatchesCronEmail(params: {
  inserted: number;
  skipped: number;
  errors: number;
  insertedMatches: CronMatchItem[];
  skippedMatches: CronMatchItem[];
  reminderOnlyMatches?: ReminderOnlyMatchItem[];
  channelMatches?: ChannelMatchItem[];
  from: string;
  to: string;
}): Promise<void> {
  const to = 'ahmed.m.maamoun94@gmail.com';
  const { inserted, skipped, errors, insertedMatches, skippedMatches, reminderOnlyMatches = [], channelMatches = [], from, to: windowTo } = params;
  const timestamp = new Date().toUTCString();

  function matchRows(matches: CronMatchItem[]): string {
    if (matches.length === 0) return '<tr><td colspan="3" style="padding:8px 12px;color:#888;font-size:13px;">None</td></tr>';
    return matches
      .sort((a, b) => a.kickoffTime.getTime() - b.kickoffTime.getTime())
      .map(m => `
        <tr>
          <td style="padding:7px 12px;border-bottom:1px solid #f0f0f0;font-size:12px;color:#888;">${m.leagueName}</td>
          <td style="padding:7px 12px;border-bottom:1px solid #f0f0f0;font-size:13px;font-weight:500;">${m.homeTeamName} <span style="color:#aaa;font-weight:400;">vs</span> ${m.awayTeamName}</td>
          <td style="padding:7px 12px;border-bottom:1px solid #f0f0f0;font-size:12px;color:#888;white-space:nowrap;">${formatShortDate(m.kickoffTime)}</td>
        </tr>`)
      .join('');
  }

  function matchTable(title: string, color: string, matches: CronMatchItem[], count: number): string {
    return `
      <div style="margin-top:20px;">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
          <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${color};"></span>
          <span style="font-size:13px;font-weight:600;color:#333;">${title} (${count})</span>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f8f8f8;">
              <th style="padding:6px 12px;text-align:left;font-size:11px;color:#888;font-weight:500;">League</th>
              <th style="padding:6px 12px;text-align:left;font-size:11px;color:#888;font-weight:500;">Match</th>
              <th style="padding:6px 12px;text-align:left;font-size:11px;color:#888;font-weight:500;">Kickoff (CLT)</th>
            </tr>
          </thead>
          <tbody>${matchRows(matches)}</tbody>
        </table>
      </div>`;
  }

  function reminderOnlySection(matches: ReminderOnlyMatchItem[]): string {
    if (!matches.length) return '';
    const rows = matches
      .sort((a, b) => a.kickoffTime.getTime() - b.kickoffTime.getTime())
      .map(m => {
        const recipientsStr = m.recipients.length
          ? m.recipients.map(r => `${r.name} (${r.email || 'no notification email configured'})`).join(', ')
          : '<em style="color:#aaa;">no one selected both teams</em>';
        return `
        <tr>
          <td style="padding:7px 12px;border-bottom:1px solid #f0f0f0;font-size:12px;color:#888;">${m.leagueName}</td>
          <td style="padding:7px 12px;border-bottom:1px solid #f0f0f0;font-size:13px;font-weight:500;white-space:nowrap;">${m.homeTeamName} <span style="color:#aaa;font-weight:400;">vs</span> ${m.awayTeamName}</td>
          <td style="padding:7px 12px;border-bottom:1px solid #f0f0f0;font-size:12px;color:#888;white-space:nowrap;">${formatShortDate(m.kickoffTime)}</td>
          <td style="padding:7px 12px;border-bottom:1px solid #f0f0f0;font-size:12px;">${recipientsStr}</td>
        </tr>`;
      })
      .join('');

    return `
      <div style="margin-top:20px;">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
          <span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#a855f7;"></span>
          <span style="font-size:13px;font-weight:600;color:#333;">Reminder-only games (${matches.length})</span>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f8f8f8;">
              <th style="padding:6px 12px;text-align:left;font-size:11px;color:#888;font-weight:500;">League</th>
              <th style="padding:6px 12px;text-align:left;font-size:11px;color:#888;font-weight:500;">Match</th>
              <th style="padding:6px 12px;text-align:left;font-size:11px;color:#888;font-weight:500;">Kickoff (CLT)</th>
              <th style="padding:6px 12px;text-align:left;font-size:11px;color:#888;font-weight:500;">Current subscribers</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  const html = `
    <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#6366f1;padding:16px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;color:#fff;font-size:18px;">Cron: fetch-matches</h2>
        <p style="margin:4px 0 0;color:rgba(255,255,255,0.8);font-size:12px;">${timestamp}</p>
        <p style="margin:4px 0 0;color:rgba(255,255,255,0.8);font-size:12px;">Window: ${from} → ${windowTo}</p>
      </div>
      <div style="padding:20px 24px;border:1px solid #e5e5e5;border-top:none;border-radius:0 0 8px 8px;">
        <table style="width:100%;border-collapse:collapse;">
          <tbody>
            <tr>
              <td style="padding:6px 12px;border-bottom:1px solid #f0f0f0;color:#555;font-size:13px;">Inserted</td>
              <td style="padding:6px 12px;border-bottom:1px solid #f0f0f0;font-weight:700;font-size:13px;color:#16a34a;">${inserted}</td>
            </tr>
            <tr>
              <td style="padding:6px 12px;border-bottom:1px solid #f0f0f0;color:#555;font-size:13px;">Already in DB</td>
              <td style="padding:6px 12px;border-bottom:1px solid #f0f0f0;font-weight:700;font-size:13px;color:#888;">${skipped}</td>
            </tr>
            <tr>
              <td style="padding:6px 12px;color:#555;font-size:13px;">Errors</td>
              <td style="padding:6px 12px;font-weight:700;font-size:13px;color:${errors > 0 ? '#dc2626' : '#888'};">${errors}</td>
            </tr>
          </tbody>
        </table>
        ${matchTable('Inserted matches', '#16a34a', insertedMatches, inserted)}
        ${skipped > 0 ? matchTable('Already in DB', '#9ca3af', skippedMatches, skipped) : ''}
        ${reminderOnlySection(reminderOnlyMatches)}
        ${channelsSection(channelMatches)}
      </div>
    </div>`;

  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to,
    subject: `[Cron] fetch-matches — ${inserted} inserted, ${skipped} already in DB`,
    html,
  });
}

// ─── Cron Run Notification ────────────────────────────────────────────────────

export interface RemindedUser {
  name: string;
  email: string;
}

export async function sendCronRunEmail(
  cronName: string,
  summary: Record<string, string | number>,
  remindedUsers?: RemindedUser[],
  pushNotifiedUserNames?: string[],
): Promise<void> {
  const to = 'ahmed.m.maamoun94@gmail.com';
  const timestamp = new Date().toUTCString();

  const rows = Object.entries(summary)
    .map(
      ([key, val]) => `
      <tr>
        <td style="padding:6px 12px;border-bottom:1px solid #f0f0f0;color:#555;font-size:13px;">${key}</td>
        <td style="padding:6px 12px;border-bottom:1px solid #f0f0f0;font-weight:600;font-size:13px;">${val}</td>
      </tr>`
    )
    .join('');

  const remindedBlock = remindedUsers && remindedUsers.length > 0
    ? `
      <div style="margin-top:16px;">
        <div style="font-size:13px;font-weight:600;color:#555;margin-bottom:6px;">Reminded via email (${remindedUsers.length}):</div>
        <ul style="margin:0;padding:0 0 0 18px;font-size:13px;color:#1a1a1a;">
          ${remindedUsers.map(u => `<li style="margin-bottom:2px;">${u.name} (${u.email})</li>`).join('')}
        </ul>
      </div>`
    : '';

  const pushBlock = pushNotifiedUserNames && pushNotifiedUserNames.length > 0
    ? `
      <div style="margin-top:12px;">
        <div style="font-size:13px;font-weight:600;color:#555;margin-bottom:6px;">Reminded via push (${pushNotifiedUserNames.length} device user${pushNotifiedUserNames.length !== 1 ? 's' : ''}):</div>
        <ul style="margin:0;padding:0 0 0 18px;font-size:13px;color:#1a1a1a;">
          ${pushNotifiedUserNames.map(name => `<li style="margin-bottom:2px;">${name}</li>`).join('')}
        </ul>
      </div>`
    : '';

  const html = `
    <div style="font-family:sans-serif;max-width:480px;margin:0 auto;color:#1a1a1a;">
      <div style="background:#6366f1;padding:16px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;color:#fff;font-size:18px;">Cron: ${cronName}</h2>
        <p style="margin:4px 0 0;color:rgba(255,255,255,0.8);font-size:12px;">${timestamp}</p>
      </div>
      <div style="padding:20px 24px;border:1px solid #e5e5e5;border-top:none;border-radius:0 0 8px 8px;">
        <table style="width:100%;border-collapse:collapse;">
          <tbody>${rows}</tbody>
        </table>
        ${remindedBlock}
        ${pushBlock}
      </div>
    </div>`;

  await transporter.sendMail({
    from: `Football Predictions <${process.env.GMAIL_USER}>`,
    to,
    subject: `[Cron] ${cronName} finished`,
    html,
  });
}
