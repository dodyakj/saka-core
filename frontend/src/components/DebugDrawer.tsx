import React, { useState } from 'react';
import { Button, Card, Descriptions, Drawer, Space, Table, Tag, Alert } from 'antd';
import { BugOutlined, ReloadOutlined } from '@ant-design/icons';
import { DebugInfoDto, DebugLevel } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  debugLevel: DebugLevel;
  debugInfo: DebugInfoDto | null;
  onChangeDebugLevel: (level: DebugLevel) => void;
  onReloadDebugInfo: () => Promise<void>;
}

export const DebugDrawer: React.FC<Props> = ({
  open,
  onClose,
  debugLevel,
  debugInfo,
  onChangeDebugLevel,
  onReloadDebugInfo
}) => {
  const [reloading, setReloading] = useState(false);

  const handleReload = async () => {
    setReloading(true);
    try {
      await onReloadDebugInfo();
    } finally {
      setReloading(false);
    }
  };

  return (
    <Drawer
      title={
        <Space>
          <BugOutlined className="text-amber-500" />
          <span>SAKA Developer Mode ({debugLevel === 'off' ? 'Inactive' : `?debug=${debugLevel}`})</span>
        </Space>
      }
      placement="right"
      width={620}
      open={open}
      onClose={onClose}
      extra={
        <Button size="small" icon={<ReloadOutlined />} loading={reloading} onClick={handleReload}>
          Refresh
        </Button>
      }
    >
      <div className="space-y-5">
        <Card size="small" title="Select Odoo-Style Debug Level">
          <Space wrap>
            <Button
              size="small"
              type={debugLevel === '1' ? 'primary' : 'default'}
              onClick={() => onChangeDebugLevel('1')}
            >
              Developer Mode (?debug=1)
            </Button>
            <Button
              size="small"
              type={debugLevel === 'assets' ? 'primary' : 'default'}
              onClick={() => onChangeDebugLevel('assets')}
            >
              Assets Mode (?debug=assets)
            </Button>
            <Button
              size="small"
              type={debugLevel === 'tests' ? 'primary' : 'default'}
              onClick={() => onChangeDebugLevel('tests')}
            >
              Tests &amp; Security (?debug=tests)
            </Button>
            <Button size="small" danger onClick={() => onChangeDebugLevel('off')}>
              Deactivate
            </Button>
          </Space>
          <p className="text-xs text-slate-400 mt-3 mb-0">
            • <strong>debug=1</strong>: Menampilkan nama model/tabel DB, technical field badge di samping label form, &amp; Odoo Field Inspector Tooltip saat hover.
            <br />• <strong>debug=assets</strong>: Memeriksa bundle JS/CSS Vite, modul plugin .NET yang termuat, &amp; slot UI (vSAKABETA0.1).
            <br />• <strong>debug=tests</strong>: Menampilkan status kontrol keamanan, penyedia DB, &amp; diagnosa runtime.
          </p>
        </Card>

        {debugInfo ? (
          <>
            <Descriptions bordered size="small" column={2} title="Runtime Environment">
              <Descriptions.Item label="Edition">
                <Tag color={debugInfo.edition === 'PRIME' ? 'gold' : 'green'}>{debugInfo.edition}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Database Provider">
                <Tag color="blue">{debugInfo.dbProvider}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Active Role">
                <Tag color="purple">{debugInfo.activeUserRole}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Prime Plugin">
                {debugInfo.primePluginLoaded ? 'Loaded' : 'Not Loaded (Core)'}
              </Descriptions.Item>
            </Descriptions>

            <Card size="small" title={`Database Models (${debugInfo.models.length})`}>
              <Table
                size="small"
                pagination={false}
                rowKey="model"
                dataSource={debugInfo.models}
                columns={[
                  { title: 'PostgreSQL Schema.Table', dataIndex: 'model', render: (v) => <span className="font-mono text-xs">{v}</span> },
                  { title: 'CLR Entity', dataIndex: 'clrType', render: (v) => <span className="font-mono text-xs">{v}</span> },
                  { title: 'Rows', dataIndex: 'rows', align: 'right', render: (v) => <span className="font-mono font-bold">{v}</span> }
                ]}
              />
            </Card>

            {(debugLevel === 'assets' || debugLevel === 'tests') && (
              <>
                <Card size="small" title={`Loaded .NET Assemblies (${debugInfo.assemblies.length})`}>
                  <Table
                    size="small"
                    pagination={false}
                    rowKey="id"
                    dataSource={debugInfo.assemblies}
                    columns={[
                      { title: 'Module ID', dataIndex: 'id', render: (v) => <span className="font-mono text-xs">{v}</span> },
                      { title: 'Assembly', dataIndex: 'assembly', render: (v) => <span className="font-mono text-xs">{v}</span> },
                      { title: 'Edition', dataIndex: 'edition', render: (v) => <Tag color={v === 'PRIME' ? 'gold' : 'green'}>{v}</Tag> }
                    ]}
                  />
                </Card>

                <Card size="small" title={`Web Asset Bundles (${debugInfo.webAssets.length})`}>
                  <Space wrap>
                    {debugInfo.webAssets.map((asset) => (
                      <Tag key={asset} className="font-mono text-xs">
                        /assets/{asset}
                      </Tag>
                    ))}
                  </Space>
                </Card>
              </>
            )}
          </>
        ) : (
          <Alert
            type="warning"
            showIcon
            message="Login sebagai ADMIN atau SUPERADMIN untuk melihat metadata teknis server."
          />
        )}
      </div>
    </Drawer>
  );
};
