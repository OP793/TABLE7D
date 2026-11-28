import { Link } from 'react-router'
import { Empty } from '../components/States'

export default function NotFound() {
  return (
    <div className="page">
      <Empty title="Page not found">
        <Link to="/" className="btn btn--primary">
          See tonight's deals
        </Link>
      </Empty>
    </div>
  )
}
