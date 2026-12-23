import { createApp } from './vendor/vue.esm-browser.prod.js';

const patientPath = '/api/patients/demo-patient/assessments';
const recordPath = id => '/api/scale-records/' + encodeURIComponent(id);

async function call(path, method = 'GET', payload) {
  const request = { method };
  if (payload !== undefined) {
    request.headers = { 'Content-Type': 'application/json' };
    request.body = JSON.stringify(payload);
  }
  const response = await fetch(path, request);
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.message ?? '操作失败');
    error.details = data.fieldErrors ?? [];
    throw error;
  }
  return data;
}

const blankForm = () => ({ b2: '', years: '', b12: '', note: '' });

createApp({
  data: () => ({
    assessments: [], record: null, form: blankForm(), busy: false, error: '', errors: {}, notice: ''
  }),
  async mounted() {
    await this.run(async () => {
      await this.refreshList();
      const id = new URLSearchParams(location.search).get('record');
      if (id) await this.load(id);
    });
  },
  methods: {
    async run(work) {
      this.busy = true;
      this.error = '';
      this.errors = {};
      this.notice = '';
      try {
        await work();
      } catch (error) {
        this.error = error.message || '操作失败';
        this.errors = Object.fromEntries((error.details ?? []).map(field => [field.fieldId, field.message]));
      } finally {
        this.busy = false;
      }
    },
    invalid(fieldId) {
      return Boolean(this.errors[fieldId]);
    },
    dateLabel(iso) {
      return new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
    },
    async refreshList() {
      this.assessments = (await call(patientPath)).items;
    },
    async open(id) {
      await this.run(() => this.load(id));
    },
    async load(id) {
      this.record = null;
      this.form = blankForm();
      this.apply(await call(recordPath(id)));
      history.replaceState(null, '', '?record=' + encodeURIComponent(id));
    },
    apply(record) {
      this.record = record;
      const answers = new Map(record.answers.map(answer => [answer.fieldId, answer.value]));
      const string = id => answers.get(id) == null ? '' : String(answers.get(id));
      this.form = {
        b2: string('history.b2'), years: string('history.b2_1'),
        b12: string('history.b12'), note: string('history.b12_1')
      };
    },
    async create() {
      await this.run(async () => {
        this.record = null;
        const created = await call(patientPath, 'POST', {
          assessedAt: new Date().toISOString(),
          confirmedProfileFields: [],
          scales: [{ scaleCode: 'MEDICAL-HISTORY', scaleVersion: '1' }]
        });
        await this.refreshList();
        await this.load(created.records[0].recordId);
      });
    },
    async save() {
      await this.run(async () => {
        const { b2, years, b12, note } = this.form;
        const numeric = input => input === '' ? null : Number(input);
        const desired = [['history.b2', numeric(b2)], ['history.b12', numeric(b12)]];
        if (b2 === '1') desired.push(['history.b2_1', numeric(years)]);
        if (b12 === '2') desired.push(['history.b12_1', note.trim() ? note : null]);
        const saved = new Map(this.record.answers.map(answer => [answer.fieldId, answer.value]));
        const changes = desired.filter(([fieldId, value]) => value !== saved.get(fieldId))
          .map(([fieldId, value]) => ({
            fieldId, occurrenceKey: 'default', answerState: value === null ? 'UNANSWERED' : 'ANSWERED', value
          }));
        if (changes.length === 0) {
          this.notice = '本次无需更新';
          return;
        }
        const updated = await call(recordPath(this.record.recordId) + '/answers', 'PATCH', {
          expectedRevision: this.record.revision, changes
        });
        this.apply(updated);
        this.notice = '草稿已保存';
      });
    }
  }
}).mount('#app');
