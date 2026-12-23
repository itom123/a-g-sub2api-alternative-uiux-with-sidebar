// Install the shared plugins once, before the first chart component mounts.
// Routes without charts do not need Chart.js or its document listeners.
import { installChartTheme } from '@/utils/chartTheme'

installChartTheme()
export * from 'vue-chartjs'
