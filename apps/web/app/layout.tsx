import type {Metadata} from 'next';
import '@fontsource-variable/inter';
import '@fontsource/jetbrains-mono/400.css';
import './styles.css';
// Keep both HTML entry points fresh on deployment. Next still fingerprints static assets.
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'AEGIS NODE · Security operations',description:'Authorized security assessments and evidence review'};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
