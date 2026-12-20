import regular from '../edp-logo.png';
import smallDark from '../edp-logo-small-dark.png';

export function EdpLogo({ compact = false }) {
  return compact
    ? <img className="edp-logo" src={smallDark} alt="EDP" width="1000" height="370" />
    : <img className="edp-logo" src={regular} alt="EDP" width="1001" height="375" />;
}
