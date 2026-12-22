import { createRouter, createWebHistory } from 'vue-router'
import RecordsPage from '../pages/assessments/RecordsPage.vue'
import HomePage from '../pages/HomePage.vue'
import LoginPage from '../pages/auth/LoginPage.vue'
import NotFoundPage from '../pages/NotFoundPage.vue'
import PatientsPage from '../pages/patients/PatientsPage.vue'
import PatientPage from '../pages/patients/PatientPage.vue'
import ScalePage from '../pages/forms/ScalePage.vue'

export default createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', name: 'home', component: HomePage },
    { path: '/login', name: 'login', component: LoginPage },
    { path: '/patients', name: 'patients', component: PatientsPage },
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
    { path: '/:pathMatch(.*)*', name: 'not-found', component: NotFoundPage },
  ],
})
