import assert from 'node:assert/strict';
import fs from 'node:fs';
import http, { type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { after, before, describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServerApp } from '../server/app.ts';
import { resolveStoragePaths, type StoragePaths } from '../server/config/storagePaths.ts';
import { initializeDatabase } from '../server/db/database.ts';
import { MathText } from '../src/components/common/MathText.tsx';
import { SmartboardStageView } from '../src/components/interactive-learning/SmartboardStageView.tsx';
import {
  createInitialTwoPlayerSession,
  extractTwoPlayerCorrectAnswerText,
  getPlayerOrderedOptionsForSession,
  isDerangement,
  POINTS_PER_CORRECT_ANSWER,
  revealTwoPlayerRound,
  selectPlayerChoiceInRound,
  type TwoPlayerConfig,
} from '../src/components/interactive-learning/twoPlayerCompetitionLogic.ts';
import { TwoPlayerCompetitionStageView } from '../src/components/interactive-learning/TwoPlayerCompetitionStageView.tsx';
import { LiveBoardView } from '../src/components/live/LiveBoardView.tsx';
import { QuestionDetailsModal } from '../src/components/question-bank/QuestionDetailsModal.tsx';
import { QuestionFormModal } from '../src/components/question-bank/QuestionFormModal.tsx';
import type { InteractiveActivityRecord, InteractiveLearningQuestion } from '../src/types/interactiveLearning.ts';
import type { TeacherLiveSessionDetails } from '../src/types/liveSession.ts';
import type { QuestionRecord } from '../src/types/questionBank.ts';
import {
  hasMathDelimiters,
  parseMathSegments,
  renderLatexToHtml,
} from '../src/utils/mathText.ts';

describe('QuizClass KaTeX Math Formulas Support Suite', () => {
  let tempDataDir: string;
  let storagePaths: StoragePaths;
  let db: DatabaseSync;
  let httpServer: Server;
  let baseUrl: string;

  before(async () => {
    tempDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quizclass-math-'));
    storagePaths = resolveStoragePaths(tempDataDir);
    db = initializeDatabase(storagePaths.dbFilePath);
    const app = createServerApp(db, storagePaths);
    httpServer = http.createServer(app);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (httpServer?.listening) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
    if (db) db.close();
    fs.rmSync(tempDataDir, { recursive: true, force: true });
  });

  it('1. renders plain text questions without math delimiters unchanged and without KaTeX markup', () => {
    const plain = 'ما عاصمة العراق؟ السعر 50$ وربما $60 دولاراً فقط.';
    assert.equal(hasMathDelimiters(plain), false);

    const html = renderToStaticMarkup(
      React.createElement(MathText, { text: plain, as: 'p' })
    );
    assert.equal(html, `<p>${plain}</p>`);
    assert.doesNotMatch(html, /class="katex"/);
  });

  it('2. parses and renders exponents and square roots with KaTeX cleanly', () => {
    const circleEq = '\\( (x-h)^2+(y-k)^2=r^2 \\)';
    const radiusEq = '\\( r=\\sqrt{h^2+k^2-c} \\)';
    assert.equal(hasMathDelimiters(circleEq), true);
    assert.equal(hasMathDelimiters(radiusEq), true);

    const html1 = renderToStaticMarkup(React.createElement(MathText, { text: circleEq }));
    const html2 = renderToStaticMarkup(React.createElement(MathText, { text: radiusEq }));

    assert.match(html1, /dir="ltr"/);
    assert.match(html1, /class="qc-math-inline"/);
    assert.match(html1, /class="katex"/);
    assert.match(html2, /class="katex"/);
    assert.match(html2, /sqrt/);
  });

  it('3. renders mathematical fractions in both inline (\\(...\\)) and display ($$...$$) modes', () => {
    const inlineDist = '\\( \\frac{|Ax+By+C|}{\\sqrt{A^2+B^2}} \\)';
    const displayPoly = '$$ x^2+y^2+Ax+By+C=0 $$';

    const inlineHtml = renderToStaticMarkup(React.createElement(MathText, { text: inlineDist }));
    assert.match(inlineHtml, /data-math-mode="inline"/);
    assert.match(inlineHtml, /class="katex"/);
    assert.match(inlineHtml, /mfrac/);

    const displayHtml = renderToStaticMarkup(React.createElement(MathText, { text: displayPoly }));
    assert.match(displayHtml, /data-math-mode="display"/);
    assert.match(displayHtml, /class="qc-math-block"/);
    assert.match(displayHtml, /katex-display/);
  });

  it('4. renders equations across all four options in QuestionFormModal live preview, QuestionDetailsModal, SmartboardStageView, and LiveBoardView', () => {
    const mathQuestion: QuestionRecord = {
      id: 'q-math-1',
      type: 'multiple_choice',
      prompt: 'أوجد معادلة الدائرة التي مركزها \\( (h,k) \\) ونصف قطرها \\( r \\):',
      imagePath: null,
      imageUrl: null,
      correctBoolean: null,
      subject: 'الرياضيات',
      grade: 'الخامس العلمي',
      topic: 'الدائرة',
      difficulty: 'medium',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      options: [
        {
          id: 'opt-m1',
          questionId: 'q-math-1',
          optionOrder: 0,
          optionText: '\\( (x-h)^2+(y-k)^2=r^2 \\)',
          imagePath: null,
          imageUrl: null,
          isCorrect: true,
        },
        {
          id: 'opt-m2',
          questionId: 'q-math-1',
          optionOrder: 1,
          optionText: '\\( r=\\sqrt{h^2+k^2-c} \\)',
          imagePath: null,
          imageUrl: null,
          isCorrect: false,
        },
        {
          id: 'opt-m3',
          questionId: 'q-math-1',
          optionOrder: 2,
          optionText: '\\( \\frac{|Ax+By+C|}{\\sqrt{A^2+B^2}} \\)',
          imagePath: null,
          imageUrl: null,
          isCorrect: false,
        },
        {
          id: 'opt-m4',
          questionId: 'q-math-1',
          optionOrder: 3,
          optionText: '\\( x^2+y^2+Ax+By+C=0 \\)',
          imagePath: null,
          imageUrl: null,
          isCorrect: false,
        },
      ],
    };

    // QuestionFormModal live preview automatically activates for math questions
    const formHtml = renderToStaticMarkup(
      React.createElement(QuestionFormModal, {
        isOpen: true,
        editingQuestion: mathQuestion,
        isSaving: false,
        onClose: () => {},
        onSubmit: async () => {},
        onUploadImage: async () => ({
          imagePath: 'x',
          imageUrl: '/x',
          mimeType: 'image/png',
          sizeBytes: 10,
        }),
        onCleanupUnusedImage: async () => {},
      })
    );
    assert.match(formHtml, /data-testid="question-form-live-preview"/);
    assert.match(formHtml, /معاينة السؤال كما سيظهر أثناء المسابقة/);
    const formKatexMatches = formHtml.match(/class="katex"/g) ?? [];
    // 2 inline equations in prompt + 4 options = at least 6 KaTeX blocks in preview
    assert.ok(formKatexMatches.length >= 6);

    // QuestionDetailsModal
    const detailsHtml = renderToStaticMarkup(
      React.createElement(QuestionDetailsModal, {
        question: mathQuestion,
        onClose: () => {},
      })
    );
    assert.ok((detailsHtml.match(/class="katex"/g) ?? []).length >= 6);

    // SmartboardStageView (including explanation math)
    const activity: InteractiveActivityRecord = {
      id: 'act-math',
      title: 'نشاط الرياضيات',
      subject: 'الرياضيات',
      grade: 'الخامس العلمي',
      autoFullscreen: false,
      questionCount: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      questions: [
        {
          ...mathQuestion,
          explanation: 'الصيغة القياسية لمعادلة الدائرة هي \\( (x-h)^2+(y-k)^2=r^2 \\).',
        },
      ],
    };
    const smartboardHtml = renderToStaticMarkup(
      React.createElement(SmartboardStageView, {
        activity,
        onExitToActivities: () => {},
      })
    );
    assert.ok((smartboardHtml.match(/class="katex"/g) ?? []).length >= 6);

    // LiveBoardView during answering phase
    const nowIso = new Date().toISOString();
    const liveDetails: TeacherLiveSessionDetails = {
      id: 'live-1',
      quizId: 'qz-1',
      quizTitle: 'مسابقة الرياضيات',
      quizSubject: 'الرياضيات',
      quizGrade: 'الخامس العلمي',
      pinCode: '123456',
      hostToken: 'host',
      status: 'running',
      currentQuestionIndex: 0,
      currentPhase: 'answering',
      phaseStartedAt: nowIso,
      phaseEndsAt: new Date(Date.now() + 20000).toISOString(),
      phaseDurationMs: 30000,
      serverNowMs: Date.now(),
      remainingMs: 20000,
      questionCount: 1,
      participantCount: 0,
      connectedParticipantCount: 0,
      answeredCount: 0,
      networkAddresses: [],
      primaryJoinUrl: 'http://localhost:3000/join?pin=123456',
      primaryQrDataUrl: '',
      settings: {
        questionIntroSeconds: 3,
        advanceMode: 'manual',
        autoAdvanceSeconds: 5,
        allowAnswerChange: true,
        allowLateJoin: true,
        scoringMode: 'speed_and_accuracy',
        fullScreenMode: false,
      },
      participants: [],
      currentQuestion: {
        id: 'sq-1',
        questionOrder: 0,
        type: 'multiple_choice',
        prompt: mathQuestion.prompt,
        imageUrl: null,
        timeLimitSeconds: 30,
        points: 1000,
        options: mathQuestion.options.map((o, i) => ({
          id: o.id,
          optionOrder: i,
          optionText: o.optionText,
          imageUrl: null,
        })),
      },
      questionResults: null,
      finalResults: [],
      createdAt: nowIso,
      startedAt: nowIso,
      endedAt: null,
      updatedAt: nowIso,
    };
    const liveHtml = renderToStaticMarkup(
      React.createElement(LiveBoardView, {
        session: liveDetails,
        socketConnected: true,
        isMutating: false,
        onNextQuestion: async () => {},
        onCompleteSession: async () => {},
      })
    );
    assert.ok((liveHtml.match(/class="katex"/g) ?? []).length >= 6);
  });

  it('5. preserves Arabic RTL text mixed with LTR KaTeX and emits zero console warnings for Arabic inside \\text{...}', () => {
    const warnings: unknown[] = [];
    const origWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args);

    try {
      const mixed =
        'إذا كانت \\( \\text{المساحة} = \\pi r^2 \\) احسب نصف القطر عندما تكون المساحة $$ A = \\frac{100}{\\pi} $$ سم مربع.';
      const segments = parseMathSegments(mixed);
      assert.equal(segments.length, 5);
      assert.equal(segments[0].type, 'text');
      assert.equal(segments[1].type, 'inline');
      assert.equal(segments[2].type, 'text');
      assert.equal(segments[3].type, 'display');
      assert.equal(segments[4].type, 'text');

      const html = renderToStaticMarkup(React.createElement(MathText, { text: mixed, as: 'p' }));
      assert.match(html, /إذا كانت/);
      assert.match(html, /سم مربع\./);
      assert.match(html, /dir="ltr" data-math-mode="inline" class="qc-math-inline"/);
      assert.match(html, /dir="ltr" data-math-mode="display" class="qc-math-block"/);
      assert.equal(warnings.length, 0, 'KaTeX must not log console warnings for Arabic text');
    } finally {
      console.warn = origWarn;
    }
  });

  it('6. renders long polynomial equations cleanly inside overflow-controlled containers without throwing', () => {
    const longEq =
      '$$ P(x) = a_n x^n + a_{n-1} x^{n-1} + \\cdots + a_2 x^2 + a_1 x + a_0 = \\sum_{k=0}^{n} a_k x^k = \\frac{(x^2-1)(x^2+2x+5)(x^3-4x+7)}{\\sqrt{x^4+3x^2+9}} $$';
    const rendered = renderLatexToHtml(longEq.slice(2, -2).trim(), true);
    assert.match(rendered, /katex-display/);

    const html = renderToStaticMarkup(React.createElement(MathText, { text: longEq }));
    assert.match(html, /class="qc-math-block"/);
    assert.match(html, /dir="ltr"/);
  });

  it('7. creates, edits, and re-saves a question with LaTeX formulas in SQLite without altering backslashes or breaking plain text questions', async () => {
    const createRes = await fetch(`${baseUrl}/api/questions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'multiple_choice',
        prompt: 'احسب البعد \\( d = \\frac{|Ax+By+C|}{\\sqrt{A^2+B^2}} \\)',
        imagePath: null,
        correctBoolean: null,
        subject: 'الرياضيات',
        grade: 'العاشر',
        options: [
          { optionText: '\\( \\frac{5}{\\sqrt{2}} \\)', imagePath: null, isCorrect: true },
          { optionText: '\\( \\sqrt{5} \\)', imagePath: null, isCorrect: false },
          { optionText: 'نصف القطر العادي', imagePath: null, isCorrect: false },
          { optionText: '\\( x^2+y^2=1 \\)', imagePath: null, isCorrect: false },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as QuestionRecord;
    assert.equal(created.prompt, 'احسب البعد \\( d = \\frac{|Ax+By+C|}{\\sqrt{A^2+B^2}} \\)');
    assert.equal(created.options[0].optionText, '\\( \\frac{5}{\\sqrt{2}} \\)');

    // Edit the saved question and re-save
    const updateRes = await fetch(`${baseUrl}/api/questions/${created.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'multiple_choice',
        prompt: 'أوجد قيمة $$ r = \\sqrt{h^2+k^2-c} $$ بعد التعديل',
        imagePath: null,
        correctBoolean: null,
        subject: 'الرياضيات',
        grade: 'العاشر',
        options: [
          { optionText: '\\( r = 5 \\)', imagePath: null, isCorrect: true },
          { optionText: '\\( r = \\sqrt{10} \\)', imagePath: null, isCorrect: false },
        ],
      }),
    });
    assert.equal(updateRes.status, 200);
    const updated = (await updateRes.json()) as QuestionRecord;
    assert.equal(updated.prompt, 'أوجد قيمة $$ r = \\sqrt{h^2+k^2-c} $$ بعد التعديل');
    assert.equal(updated.options.length, 2);
    assert.equal(updated.options[1].optionText, '\\( r = \\sqrt{10} \\)');
  });

  it('8. displays KaTeX math questions and deranged math options in TwoPlayerCompetitionStageView with accurate scoring and feedback', () => {
    const mathMcQuestion: InteractiveLearningQuestion = {
      id: 'q-2p-math',
      type: 'multiple_choice',
      prompt: 'ما معادلة الدائرة القياسية؟ \\( (x-h)^2+(y-k)^2=r^2 \\)',
      subject: 'الرياضيات',
      grade: 'الخامس',
      topic: 'الدائرة',
      difficulty: 'medium',
      imagePath: null,
      imageUrl: null,
      correctBoolean: null,
      explanation: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      options: [
        { id: 'm1', questionId: 'q-2p-math', optionOrder: 0, optionText: '\\( (x-h)^2+(y-k)^2=r^2 \\)', isCorrect: true, imagePath: null, imageUrl: null },
        { id: 'm2', questionId: 'q-2p-math', optionOrder: 1, optionText: '\\( r=\\sqrt{h^2+k^2-c} \\)', isCorrect: false, imagePath: null, imageUrl: null },
        { id: 'm3', questionId: 'q-2p-math', optionOrder: 2, optionText: '\\( \\frac{|Ax+By+C|}{\\sqrt{A^2+B^2}} \\)', isCorrect: false, imagePath: null, imageUrl: null },
        { id: 'm4', questionId: 'q-2p-math', optionOrder: 3, optionText: '\\( x^2+y^2+Ax+By+C=0 \\)', isCorrect: false, imagePath: null, imageUrl: null },
      ],
    };

    const activity: InteractiveActivityRecord = {
      id: 'act-2p-math',
      title: 'منافسة الرياضيات',
      subject: 'الرياضيات',
      grade: 'الخامس',
      autoFullscreen: false,
      questionCount: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      questions: [mathMcQuestion],
    };

    const config: TwoPlayerConfig = {
      p1Name: 'علي',
      p1AvatarId: 'avatar_robot',
      p2Name: 'زينب',
      p2AvatarId: 'avatar_cat',
      roundDurationSeconds: 20,
    };

    let session = createInitialTwoPlayerSession(20, [mathMcQuestion]);
    const p1Opts = getPlayerOrderedOptionsForSession(session, mathMcQuestion, 1);
    const p2Opts = getPlayerOrderedOptionsForSession(session, mathMcQuestion, 2);
    assert.equal(
      isDerangement(
        p1Opts.map((o) => o.id),
        p2Opts.map((o) => o.id)
      ),
      true
    );

    // P1 picks correct math option 'm1', P2 picks wrong math option 'm3'
    session = {
      ...session,
      roundState: selectPlayerChoiceInRound(session.roundState, 1, { selectedOptionId: 'm1' }),
    };
    session = {
      ...session,
      roundState: selectPlayerChoiceInRound(session.roundState, 2, { selectedOptionId: 'm3' }),
    };
    session = {
      ...session,
      roundState: revealTwoPlayerRound(session.roundState, mathMcQuestion),
    };

    assert.equal(session.roundState.p1Outcome, 'correct');
    assert.equal(session.roundState.p2Outcome, 'wrong');
    assert.equal(session.roundState.p1Score, POINTS_PER_CORRECT_ANSWER);
    assert.equal(session.roundState.p2Score, 0);

    // Verify feedback text includes player 2's own option letter + LaTeX equation
    const p2CorrectText = extractTwoPlayerCorrectAnswerText(mathMcQuestion, p2Opts);
    assert.ok(p2CorrectText && p2CorrectText.includes('(x-h)^2+(y-k)^2=r^2'));

    const html = renderToStaticMarkup(
      React.createElement(TwoPlayerCompetitionStageView, {
        activity,
        playerConfig: config,
        initialSession: session,
        onExitToActivities: () => {},
      })
    );

    // Both panels + P2 feedback bar render KaTeX equations
    assert.ok((html.match(/class="katex"/g) ?? []).length >= 11);
    assert.match(html, /data-testid="p1-feedback-bar"[^>]*data-outcome="correct"/);
    assert.match(html, /data-testid="p2-feedback-bar"[^>]*data-outcome="wrong"/);
  });
});
