import { useNavigate } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { resolveTowerDefenseUrl } from '../../utils/towerDefense'
import styles from './index.module.scss'

function TowerDefensePage() {
  const navigate = useNavigate()
  const gameUrl = resolveTowerDefenseUrl({
    customUrl: import.meta.env.VITE_TOWER_DEFENSE_URL,
    isDev: import.meta.env.DEV,
    baseUrl: import.meta.env.BASE_URL,
  })

  const handleBack = () => {
    navigate('/')
  }

  return (
    <div className={styles.container}>
      <button className={styles.backButton} onClick={handleBack}>
        <ArrowLeft size={20} />
        <span>返回</span>
      </button>
      <iframe className={styles.gameFrame} src={gameUrl} title="Tower Defense" allowFullScreen />
    </div>
  )
}

export { TowerDefensePage }
