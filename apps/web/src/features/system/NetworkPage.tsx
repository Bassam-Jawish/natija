import { useTranslation } from 'react-i18next';
import { MonitorSmartphone } from 'lucide-react';
import { PageHeader } from '@/components/ui';
import { PageIcon } from '@/components/layout/PageIcon';
import { NetworkCard } from './NetworkCard';

/** Settings → Connect devices: the lab server's address on the local network. */
export default function NetworkPage() {
  const { t } = useTranslation('system');
  return (
    <div>
      <PageHeader title={t('network.title')} description={t('network.description')} back="/settings" icon={<PageIcon icon={MonitorSmartphone} hue="teal" />} />
      <NetworkCard />
    </div>
  );
}
