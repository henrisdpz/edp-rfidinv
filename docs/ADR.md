# Decisões de arquitetura do SmartTrack RFID

## 001 · Banco dedicado

A API usa UUIDs públicos e o PostgreSQL dedicado do SmartTrack. A instalação parte de um banco vazio. As credenciais de execução local ficam em .env.rfid. O Docker Compose utiliza um volume independente.

A planilha preservada em docs é a origem das 27 tabelas, 585 colunas, 106 relações, 197 índices e restrições, 11 domínios e 215 valores enumerados. O gerador lê o arquivo confiável com openpyxl. A migração 001 é imutável após a implantação. Para conferir a reprodução, execute `python db/generate.py` numa cópia limpa e compare o SQL e db/schema.json. Mudanças posteriores exigem nova migração incremental e atualização dos metadados da API.

| Migração | Decisão |
| --- | --- |
| 001 | Preservar antenna e reader_heartbeat vazias e as chaves compostas das tabelas particionadas. Usar bigserial nas partições para compatibilidade com PG 13. |
| 002 | Coletor portátil com versão e último sync. Zona do equipamento necessária ao inventário. Persistir escopo, assinatura e resumo imutável no fechamento. Impedir sobreposição temporal de vínculos. |
| 003 | Acrescentar INVENTORY_OVERDUE em transação separada. |
| 004 | Agenda por sede e zona, frequência positiva, responsável e próxima data. |
| 005 | Organização única, preenchimento por função e índice de unicidade. Sem RLS ou seleção de empresa. Para múltiplas organizações, rever o índice, a função e o isolamento. |
| 006 | Completar UUIDs, arquivamento lógico, atualização de timestamps, sessão revogável, segredo TOTP e auditoria com antes e depois. |
| 007 | Propagar posição do veículo aos ativos atribuídos sem alterar a evidência física da última leitura. |
| 008 | Acrescentar vínculo pai-filho em core.equipment e histórico geográfico auditado em ops.position_reading. Leituras de GPS e sede são independentes da conferência RFID. |

Reservados para evolução, sem uso no MVP, ficam PORTAL_PASS, FIXED_READER, RFID_PORTAL, FIXED_PORTAL, FIXED_SINGLE_ANTENNA, VEHICLE_MOUNTED, DESKTOP_ENCODER, GATEWAY_BLE, SERVICE, READER_OFFLINE, LOW_READ_RATE e GEOFENCE_VIOLATION. MOBILE_APP está disponível para integração futura. Nenhum SDK de fabricante foi escolhido.

## 002 · Transações e consistência

A camada de serviço Python compartilha uma transação por requisição. O bloqueio consultivo transacional serializa operações de escrita que alteram o inventário da empresa única. Simplifica a disputa entre sincronização, troca de tag, atribuição e jobs. Pode limitar concorrência em grandes frotas. O fechamento registra todas as amostras brutas e agrega por EPC no resultado. A chave client_session_uuid mantém a resposta original. A lista de resultados separada mostra o estado atual das resoluções.

O pacote é filtrado por sede para zonas e autorização do leitor. Leva o índice global de tags, ativos e veículos para reconhecer itens de outras sedes. O coletor recebe nomes de pessoas para assinatura, sem contato, documentos ou CNH. O app compara as atribuições dos ativos esperados e lidos. Mudanças geram alerta para revisão e não substituem a atribuição.

## 003 · Regras assumidas

- SPOT_CHECK usa o escopo de estoque da sede ou zona. A conferência de veículo obrigatório se aplica aos três tipos VEHICLE. Uma tag conhecida sem vínculo conta como extra. Uma tag desativada não confirma presença do ativo.
- Danificado esperado conta como encontrado e divergente. A contagem extra inclui veículo incorreto. O kit obrigatório usa ativos atribuídos e lidos, inclusive danificados, com conformidade individual separada. Uma leitura pode atender a requisitos independentes por categoria e modelo.
- Ao vincular uma tag nova, o serviço registra a codificação e a ativação. A substituição aposenta a anterior. Mudanças de base usam o formulário do veículo. Saída limpa a posição atual da viatura e entrada registra a sede. Uma coleta antiga não substitui posição mais recente.
- Inventário concluído renova a agenda de mesmo escopo pela data local de início acrescida da frequência, sem antecipar uma data já mais distante. Alertas abertos são tratados pela gestão. O worker verifica vencimentos até 30 dias à frente e atrasos a cada hora. A suspeita usa três faltas consecutivas ou mais de 30 dias desde a primeira falta da sequência, configuráveis em organization.settings. Perda exige confirmação.
- A assinatura é uma imagem de traço associada ao motorista e ao horário. Não equivale a assinatura digital certificada. O aviso de pacote antigo começa após sete dias. A reabertura offline requer autenticação recente no aparelho.
- ADMIN administra contas e tem MFA TOTP obrigatório. MANAGER opera cadastros e decisões. OPERATOR coleta e sincroniza. VIEWER consulta. AUDITOR também acessa a trilha. Relatórios estruturados omitem dados pessoais sensíveis. A API oferece metadados em /api/v1/schema para os formulários e tipos dinâmicos.

## 004 · Operação e privacidade

O servidor mantém somente hashes Argon2 de senhas e SHA-256 de tokens aleatórios. A chave TOTP precisa estar disponível para validação e fica no banco protegido pelo controle de acesso da infraestrutura. Restrinja o acesso ao banco, aos backups e a .env.rfid. Use HTTPS e volumes cifrados em implantação real. O bloqueio após cinco falhas dura 15 minutos. A sessão dura oito horas. O limitador básico de 600 requisições por IP e minuto e as métricas são locais a cada processo.

O dispositivo guarda referência, token e fila em IndexedDB no perfil do navegador. Use aparelho gerenciado com bloqueio e criptografia, sincronize e saia antes de trocar de usuário. O logout no coletor limpa token e referência. As últimas 20 confirmações ficam no aparelho. Revogue dispositivos perdidos. O job descarta partições de leituras anteriores aos 12 meses completos mais recentes. Resultados, movimentos, assinaturas e auditoria permanecem para rastreabilidade. Como política inicial, revisar anualmente a necessidade de conservação e anonimizar dados pessoais e assinaturas sem finalidade vigente após avaliação da organização. Revisar também cópias e arquivos exportados. Não há anonimização automática desses registros.
