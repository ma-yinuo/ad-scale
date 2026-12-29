import { createRouter, createWebHistory } from 'vue-router'
import ExchangePage from '../pages/exchange/ExchangePage.vue'
import RecordsPage from '../pages/assessments/RecordsPage.vue'
import HomePage from '../pages/HomePage.vue'
import LoginPage from '../pages/auth/LoginPage.vue'
import NotFoundPage from '../pages/NotFoundPage.vue'
import PatientsPage from '../pages/patients/PatientsPage.vue'
import PatientPage from '../pages/patients/PatientPage.vue'
import CarePage from '../pages/clinical/CarePage.vue'
import EncounterPage from '../pages/clinical/EncounterPage.vue'
import FollowUpPage from '../pages/clinical/FollowUpPage.vue'
import InboxPage from '../pages/clinical/InboxPage.vue'
import HelpPage from '../pages/clinical/HelpPage.vue'
import ScalePage from '../pages/forms/ScalePage.vue'

export default createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: HomePage },
    { path: '/login', name: 'login', component: LoginPage },
    { path: '/patients', name: 'patients', component: PatientsPage },
    { path: '/exchange', name: 'exchange', component: ExchangePage },
    { path: '/scales', name: 'scales', component: RecordsPage },
    {
      path: '/patients/:patientId',
      name: 'patient',
      component: PatientPage,
      props: true,
    },
    {
      path: '/patients/:patientId/scales/:recordId',
      name: 'scale',
      component: ScalePage,
      props: true,
    },
    {
      path: '/encounters/:visitId',
      name: 'encounter',
      component: EncounterPage,
      props: true,
      meta: { staffOnly: true },
    },
    {
      path: '/care',
      name: 'care',
      component: CarePage,
      meta: { staffOnly: true },
    },
    {
      path: '/care/:visitId/follow-up',
      name: 'follow-up',
      component: FollowUpPage,
      props: true,
      meta: { staffOnly: true },
    },
    {
      path: '/inbox',
      name: 'inbox',
      component: InboxPage,
      meta: { staffOnly: true },
    },
    {
      path: '/help',
      name: 'help',
      component: HelpPage,
      meta: { staffOnly: true },
    },
    { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundPage },
  ],
})
