import type { ReactNode } from "react";
import { Link } from "@remix-run/react";

export const LEGAL_CONTACT_EMAIL = "info@amodomio.com.br";
export const LEGAL_UPDATED_AT = "15 de dezembro de 2026";
export const LEGAL_ORIGIN = "https://www.amodomio.com.br";
export type LegalSection = { id: string; title: string; content: ReactNode };
export type LegalDocument = {
  title: string;
  description: string;
  path: string;
  relatedPath: string;
  relatedLabel: string;
  sections: LegalSection[];
};
function External({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="underline underline-offset-4"
    >
      {children}
    </a>
  );
}
export function LegalContact() {
  return (
    <a
      href={`mailto:${LEGAL_CONTACT_EMAIL}`}
      className="break-all font-medium underline underline-offset-4"
    >
      {LEGAL_CONTACT_EMAIL}
    </a>
  );
}

export const PUBLICATION_TERMS: LegalDocument = {
  title: "Termos de uso da central de publicações",
  description:
    "Condições para conectar contas e publicar conteúdos no TikTok, Instagram, Google Meu Negócio, YouTube e WhatsApp Status pela A Modo Mio.",
  path: "/terms/publicacoes",
  relatedPath: "/privacy/publicacoes",
  relatedLabel: "Política de privacidade da central de publicações",
  sections: [
    {
      id: "servico",
      title: "1. Sobre o serviço e estes termos",
      content: (
        <>
          <p>
            A central de publicações é uma ferramenta operada pela A Modo Mio
            para preparar e distribuir imagens, vídeos, títulos e legendas a
            contas de redes sociais autorizadas. Estes termos se aplicam ao
            módulo de publicações e às suas integrações com TikTok, Instagram,
            Google Meu Negócio (Perfil da Empresa no Google), YouTube e WhatsApp
            Status, conforme os recursos habilitados.
          </p>
          <p>
            O acesso operacional é restrito às pessoas autorizadas pela A Modo
            Mio. A disponibilidade destas páginas públicas não significa que o
            painel seja um serviço aberto ao público ou que qualquer pessoa
            possa conectar uma conta. Estes documentos não regulam pedidos de
            alimentos, contratações ou outros módulos do site.
          </p>
          <p>
            Leia também a{" "}
            <Link
              to="/privacy/publicacoes"
              className="underline underline-offset-4"
            >
              política de privacidade da central
            </Link>
            . Ao usar o módulo, o operador deve conhecer e respeitar estas
            condições e as regras das plataformas selecionadas.
          </p>
        </>
      ),
    },
    {
      id: "acesso",
      title: "2. Acesso e responsabilidade pelas contas",
      content: (
        <>
          <p>
            Conecte apenas contas que você administra ou para as quais possui
            autorização válida de publicação. Mantenha suas credenciais de
            acesso ao painel protegidas e comunique acessos suspeitos pelo
            contato informado ao final desta página.
          </p>
          <p>
            A autorização de uma plataforma deve ser realizada pelo titular ou
            administrador competente. Não forneça a senha da sua rede social à
            central: nas integrações que usam a tela de autorização do provedor,
            o login ocorre no próprio serviço. A conexão do WhatsApp pode
            depender de uma sessão vinculada ao número e do provedor
            configurado.
          </p>
        </>
      ),
    },
    {
      id: "publicacao",
      title: "3. Escolha e confirmação das publicações",
      content: (
        <>
          <p>
            Antes de publicar, revise a mídia, o título, a legenda, a conta de
            destino, os canais selecionados e as opções de privacidade ou
            divulgação comercial disponíveis. A ação de publicar autoriza o
            envio desse conteúdo aos destinos escolhidos e as consultas
            necessárias para concluir o processamento e acompanhar o resultado.
          </p>
          <p>
            Uma mesma ação pode iniciar envios independentes. Os canais podem
            aceitar, processar, rejeitar ou disponibilizar o conteúdo em
            momentos diferentes. Salvar um texto ou preparar um rascunho não é,
            por si só, autorização para publicá-lo.
          </p>
          <p>
            Se o resultado de um envio estiver incerto, confira o perfil ou
            canal de destino antes de tentar novamente. Arquivar ou eliminar o
            cadastro editorial não apaga automaticamente publicações já enviadas
            às redes.
          </p>
        </>
      ),
    },
    {
      id: "conteudo",
      title: "4. Direitos sobre imagens, vídeos e músicas",
      content: (
        <>
          <p>
            Você deve possuir os direitos ou autorizações necessários sobre
            imagens, vídeos, músicas, marcas, textos e pessoas identificáveis
            presentes no conteúdo. A escolha de uma mídia não transfere sua
            titularidade à A Modo Mio.
          </p>
          <p>
            O uso da central autoriza o tratamento técnico necessário para
            armazenar, transferir e publicar o material escolhido. Não utilize a
            ferramenta para violar direitos de terceiros, divulgar dados
            pessoais sem fundamento adequado, praticar fraude, distribuir
            conteúdo ilícito ou contornar restrições das plataformas.
          </p>
          <p>
            Identifique publicidade, parcerias e conteúdo comercial sempre que
            exigido. A possibilidade técnica de enviar um arquivo não comprova
            que seu uso é autorizado, nem garante que uma música licenciada em
            uma plataforma possa ser reutilizada em outra.
          </p>
        </>
      ),
    },
    {
      id: "tiktok",
      title: "5. TikTok",
      content: (
        <>
          <p>
            O envio ao TikTok depende da autorização da conta e das permissões
            concedidas ao aplicativo. O operador escolhe a visibilidade e as
            interações permitidas entre as opções disponibilizadas para aquela
            conta e confirma as declarações de música e conteúdo comercial
            apresentadas antes da publicação.
          </p>
          <p>
            O TikTok pode limitar contas, frequência, formato e visibilidade dos
            envios. A existência da integração não representa aprovação do
            aplicativo, auditoria concluída ou garantia de publicação pública. O
            uso interno da ferramenta continua sujeito às restrições do TikTok
            sobre aplicativos e público-alvo.
          </p>
          <p>
            Aplicam-se os{" "}
            <External href="https://www.tiktok.com/legal/page/row/terms-of-service/pt-BR">
              Termos de Serviço do TikTok
            </External>{" "}
            e suas diretrizes e políticas de conteúdo.
          </p>
        </>
      ),
    },
    {
      id: "instagram",
      title: "6. Instagram",
      content: (
        <>
          <p>
            As funcionalidades do Instagram dependem do tipo de conta, das
            permissões e da conexão com a Meta. A mídia pode ser enviada ao
            feed, como Reel ou como Story, conforme o recurso escolhido e os
            formatos aceitos pela integração.
          </p>
          <p>
            A Meta pode processar, restringir ou rejeitar o material. O operador
            permanece responsável por cumprir os{" "}
            <External href="https://help.instagram.com/581066165581870">
              Termos de Uso do Instagram
            </External>{" "}
            e as regras aplicáveis à conta e ao conteúdo.
          </p>
        </>
      ),
    },
    {
      id: "google-youtube",
      title: "7. Google Meu Negócio e YouTube",
      content: (
        <>
          <p>
            O Perfil da Empresa no Google exige autorização para a unidade de
            destino. O YouTube exige autorização para o canal escolhido; revise
            a visibilidade e a indicação de conteúdo feito para crianças antes
            do envio. A classificação de um vídeo como Short é determinada pelo
            YouTube, e não pela central.
          </p>
          <p>
            A central utiliza serviços de API do YouTube. Ao usar os recursos do
            YouTube, você também fica sujeito aos{" "}
            <External href="https://www.youtube.com/t/terms">
              Termos de Serviço do YouTube
            </External>
            . Para o Perfil da Empresa, aplicam-se os{" "}
            <External href="https://support.google.com/business/answer/9292476?hl=pt-BR">
              termos e políticas do Perfil da Empresa
            </External>
            .
          </p>
          <p>
            Os serviços podem impor limites de uso, exigências de verificação e
            regras próprias de elegibilidade e conteúdo.
          </p>
        </>
      ),
    },
    {
      id: "whatsapp",
      title: "8. WhatsApp Status",
      content: (
        <>
          <p>
            A publicação em Status depende da sessão vinculada ao número de
            WhatsApp e do provedor de integração configurado. A audiência e a
            permanência do Status seguem as opções e regras do WhatsApp. A
            confirmação de recebimento pelo serviço não comprova visualização
            por contatos.
          </p>
          <p>
            A conexão pode utilizar um provedor de terceiros e uma sessão
            vinculada. Não apresentamos essa conexão como uma API oficial de
            publicação de Status da Meta. Revise as condições do provedor e os{" "}
            <External href="https://www.whatsapp.com/legal/terms-of-service">
              Termos de Serviço do WhatsApp
            </External>{" "}
            antes de utilizar esse recurso.
          </p>
        </>
      ),
    },
    {
      id: "disponibilidade",
      title: "9. Disponibilidade, alterações e encerramento do acesso",
      content: (
        <>
          <p>
            O serviço depende de conexão com a internet, hospedagem e
            plataformas externas. Podem ocorrer atrasos, falhas, mudanças de
            API, expiração de autorizações ou indisponibilidade de recursos. Não
            há garantia de alcance, engajamento, aprovação de conteúdo ou
            publicação simultânea em todos os destinos.
          </p>
          <p>
            A A Modo Mio poderá restringir acessos ou interromper integrações
            para tratar incidentes, uso indevido, obrigações legais ou
            exigências dos provedores. Essas condições não afastam direitos
            assegurados pela legislação aplicável.
          </p>
          <p>
            Você pode revogar as permissões de um aplicativo nas configurações
            da plataforma correspondente e solicitar o encerramento do acesso ou
            a exclusão dos dados mantidos pela central pelo e-mail abaixo. A
            revogação não remove, por si só, o material já publicado nas
            plataformas.
          </p>
        </>
      ),
    },
    {
      id: "contato",
      title: "10. Contato e atualizações",
      content: (
        <>
          <p>
            Dúvidas, incidentes e solicitações relacionadas à central de
            publicações podem ser encaminhados a <LegalContact />. Informe a
            conta e a integração envolvidas, sem enviar senhas, tokens ou
            códigos de autenticação.
          </p>
          <p>
            Estes termos podem ser atualizados para refletir alterações do
            serviço ou de suas integrações. A data da versão vigente aparece no
            início desta página; mudanças relevantes devem ser comunicadas aos
            operadores afetados.
          </p>
        </>
      ),
    },
  ],
};

export const PUBLICATION_PRIVACY: LegalDocument = {
  title: "Privacidade da central de publicações",
  description:
    "Como a A Modo Mio trata dados de contas conectadas, imagens, vídeos e registros de envio nos canais sociais.",
  path: "/privacy/publicacoes",
  relatedPath: "/terms/publicacoes",
  relatedLabel: "Termos de uso da central de publicações",
  sections: [
    {
      id: "responsavel",
      title: "1. Responsável e abrangência",
      content: (
        <>
          <p>
            A A Modo Mio é responsável pelo tratamento de dados na operação de
            sua central de publicações, nos limites das atividades descritas
            nesta política. Para dúvidas sobre privacidade e exercício de
            direitos, entre em contato pelo e-mail <LegalContact />.
          </p>
          <p>
            Esta política cobre o módulo de preparação e distribuição de
            conteúdo para TikTok, Instagram, Google Meu Negócio, YouTube e
            WhatsApp Status. Ela se aplica aos operadores autorizados, às contas
            conectadas e às pessoas cujos dados estejam presentes no conteúdo ou
            nos registros de operação. Não substitui as políticas dos provedores
            nem descreve outros módulos do site.
          </p>
        </>
      ),
    },
    {
      id: "dados",
      title: "2. Dados que podem ser tratados",
      content: (
        <>
          <ul>
            <li>
              Dados de acesso do operador ao painel, como nome, e-mail, perfil
              de permissão e informações da sessão.
            </li>
            <li>
              Identificadores e informações das contas autorizadas, como nome do
              perfil, nome de usuário, canal, página ou unidade comercial,
              conforme a integração.
            </li>
            <li>
              Credenciais técnicas de autorização, como tokens de acesso e
              renovação, permissões concedidas, validade e estado da conexão.
              Não solicitamos a senha da rede social nas integrações por
              autorização do provedor.
            </li>
            <li>
              Conteúdo preparado ou selecionado pelo operador: imagens, vídeos,
              títulos, legendas, opções de privacidade, indicação de público
              infantil e identificação comercial, quando aplicáveis.
            </li>
            <li>
              Registros de publicação, incluindo datas, canais selecionados,
              identificadores externos, estado do processamento, respostas
              operacionais e erros.
            </li>
            <li>
              Registros técnicos de acesso e segurança, que podem incluir
              endereço IP, navegador e informações necessárias para diagnosticar
              falhas e prevenir uso indevido.
            </li>
          </ul>
          <p>
            Uma imagem, vídeo ou legenda pode conter dados pessoais de
            terceiros. O operador deve avaliar a necessidade desse conteúdo e
            possuir fundamento adequado para utilizá-lo.
          </p>
        </>
      ),
    },
    {
      id: "finalidades",
      title: "3. Finalidades e fundamentos do tratamento",
      content: (
        <>
          <p>
            Tratamos os dados necessários para autenticar operadores, controlar
            permissões, conectar contas, identificar o destino escolhido, enviar
            conteúdo autorizado, concluir seu processamento, consultar
            resultados, manter o histórico operacional e atender solicitações de
            suporte e privacidade.
          </p>
          <p>
            Conforme a atividade, o tratamento se apoia na execução da relação
            de uso do serviço, no cumprimento de obrigações legais, no exercício
            regular de direitos, na proteção e segurança da operação e no
            consentimento, quando exigido. A autorização técnica concedida a uma
            rede social não substitui a avaliação do fundamento adequado para
            publicar dados de outras pessoas.
          </p>
          <p>
            Não utilizamos os dados obtidos das contas conectadas para
            vendê-los, criar publicidade comportamental ou treinar modelos
            gerais de inteligência artificial.
          </p>
        </>
      ),
    },
    {
      id: "tiktok",
      title: "4. Dados da integração TikTok",
      content: (
        <>
          <p>
            Solicitamos as permissões necessárias para identificar a conta
            autorizada e publicar o conteúdo selecionado. Consultamos as
            informações do criador disponibilizadas pelo TikTok, como nome do
            perfil, opções de visibilidade, restrições de interação e limites
            aplicáveis à publicação.
          </p>
          <p>
            Quando o operador confirma um envio, o TikTok recebe a mídia e os
            metadados necessários, incluindo legenda, visibilidade e opções de
            interação ou divulgação comercial. A central conserva os
            identificadores de envio e consulta seu estado para acompanhar a
            conclusão.
          </p>
          <p>
            As mídias são disponibilizadas por URL para que o TikTok possa
            recuperá-las durante o envio. Revise o conteúdo antes de publicá-lo;
            o acesso e a exibição após a publicação seguem a{" "}
            <External href="https://www.tiktok.com/legal/page/row/privacy-policy/pt-BR">
              Política de Privacidade do TikTok
            </External>{" "}
            e as escolhas feitas na conta.
          </p>
        </>
      ),
    },
    {
      id: "instagram",
      title: "5. Dados da integração Instagram",
      content: (
        <>
          <p>
            A integração utiliza dados de autorização e identificação da conta
            profissional, da página associada quando necessária e das mídias
            escolhidas. A Meta recebe os arquivos ou suas URLs, as legendas e os
            parâmetros necessários ao envio para feed, Reels ou Stories.
          </p>
          <p>
            Identificadores das mídias e resultados de processamento podem ser
            mantidos no histórico da central. O tratamento realizado pela Meta
            segue a{" "}
            <External href="https://privacycenter.instagram.com/policy/">
              Política de Privacidade do Instagram
            </External>
            .
          </p>
        </>
      ),
    },
    {
      id: "google-youtube",
      title: "6. Dados do Google Meu Negócio e YouTube",
      content: (
        <>
          <p>
            Nas integrações Google, solicitamos autorização para publicar no
            Perfil da Empresa e para enviar vídeos ao YouTube, além da leitura
            necessária para identificar o canal autorizado e consultar o estado
            de seus vídeos. A central usa a unidade comercial configurada e o
            canal escolhido na autorização.
          </p>
          <p>
            Os dados de APIs do Google são usados somente para fornecer, manter
            e proteger as funcionalidades de publicação solicitadas. O uso e a
            transferência dessas informações seguem a{" "}
            <External href="https://developers.google.com/terms/api-services-user-data-policy">
              Política de Dados do Usuário dos Serviços de API do Google
            </External>
            , incluindo seus requisitos de Uso Limitado (Limited Use). Esses
            dados não são vendidos, usados para segmentação publicitária ou
            transferidos para fins incompatíveis com a funcionalidade
            autorizada.
          </p>
          <p>
            A central utiliza serviços de API do YouTube. O Google recebe os
            vídeos e os metadados enviados ao canal. Consulte a{" "}
            <External href="https://policies.google.com/privacy?hl=pt-BR">
              Política de Privacidade do Google
            </External>
            . Você pode revisar ou revogar a autorização em{" "}
            <External href="https://myaccount.google.com/permissions">
              Permissões da sua Conta Google
            </External>
            .
          </p>
        </>
      ),
    },
    {
      id: "whatsapp",
      title: "7. Dados do WhatsApp Status",
      content: (
        <>
          <p>
            O recurso utiliza a conexão com o número de WhatsApp vinculado, o
            provedor configurado e as mídias e legendas escolhidas. Dados
            técnicos da sessão e registros de envio podem ser tratados pelo
            provedor para manter a conexão e transmitir o Status.
          </p>
          <p>
            Os arquivos são encaminhados ao provedor e ao WhatsApp para os
            destinos selecionados. A central de publicação de Status não precisa
            de uma lista de destinatários para iniciar um envio; a audiência é
            determinada pelas regras e configurações do WhatsApp. Outros módulos
            do projeto, como atendimento ou gestão de contatos, não fazem parte
            desta política.
          </p>
          <p>
            Aplicam-se também a{" "}
            <External href="https://www.whatsapp.com/legal/privacy-policy">
              Política de Privacidade do WhatsApp
            </External>{" "}
            e as condições do provedor de conexão utilizado.
          </p>
        </>
      ),
    },
    {
      id: "compartilhamento",
      title: "8. Compartilhamento, hospedagem e transferências",
      content: (
        <>
          <p>
            Os dados são encaminhados às plataformas selecionadas para executar
            as ações autorizadas. Fornecedores de hospedagem, armazenamento e
            comunicação podem tratar as informações necessárias para operar a
            central. Pessoas responsáveis pela administração e suporte podem
            acessar dados quando necessário ao atendimento, à segurança ou ao
            cumprimento de obrigações.
          </p>
          <p>
            Arquivos usados na publicação podem precisar de URLs acessíveis pela
            plataforma de destino. Não considere esse endereço como um mecanismo
            de acesso privado e não utilize a central para armazenar conteúdo
            sigiloso.
          </p>
          <p>
            Os provedores podem operar em outros países. Quando houver
            transferência internacional de dados pessoais, devem ser observadas
            as exigências legais aplicáveis e as condições dos serviços
            envolvidos. Também poderá haver compartilhamento por obrigação legal
            ou para exercício regular de direitos, nos limites necessários.
          </p>
        </>
      ),
    },
    {
      id: "seguranca-cookies",
      title: "9. Armazenamento, segurança e cookies",
      content: (
        <>
          <p>
            As credenciais técnicas das conexões TikTok e Google são armazenadas
            criptografadas no servidor; a conexão Instagram também utiliza
            proteção das credenciais de autorização. O painel restringe o acesso
            de acordo com o perfil do operador. Outras credenciais de
            infraestrutura e de provedores são mantidas conforme a configuração
            do ambiente.
          </p>
          <p>
            Cookies de sessão são utilizados para autenticação e para validar o
            fluxo de conexão com as redes. O site também pode utilizar
            ferramentas habilitadas de análise de navegação e diagnóstico, como
            Google Tag Manager, Microsoft Clarity e Vercel Analytics. Esses
            serviços podem tratar dados de navegação segundo suas configurações
            e políticas. Para conhecê-las, consulte as políticas do{" "}
            <External href="https://policies.google.com/privacy?hl=pt-BR">
              Google
            </External>
            , da{" "}
            <External href="https://privacy.microsoft.com/pt-br/privacystatement">
              Microsoft
            </External>{" "}
            e da{" "}
            <External href="https://vercel.com/legal/privacy-policy">
              Vercel
            </External>
            .
          </p>
          <p>
            Medidas técnicas reduzem riscos, mas não garantem segurança
            absoluta. Não envie senhas ou tokens em pedidos de suporte.
          </p>
        </>
      ),
    },
    {
      id: "retencao",
      title: "10. Retenção, revogação e exclusão",
      content: (
        <>
          <p>
            Credenciais e dados operacionais são mantidos pelo período
            necessário à conexão autorizada, à prestação das funcionalidades, ao
            tratamento de incidentes e ao cumprimento de obrigações legais. O
            histórico pode ser preservado enquanto necessário à operação ou ao
            exercício regular de direitos; cessada a finalidade e inexistindo
            obrigação de conservação, os dados devem ser eliminados ou
            anonimizados, conforme aplicável.
          </p>
          <p>
            Você pode interromper futuras autorizações nas configurações de
            aplicativos conectados do TikTok, Instagram ou Google. No WhatsApp,
            também pode encerrar a sessão vinculada nas configurações de
            dispositivos conectados. A revogação de uma permissão não elimina
            automaticamente os registros locais da central.
          </p>
          <p>
            Para solicitar a exclusão dos dados mantidos pela A Modo Mio,
            escreva para <LegalContact /> com o assunto “Privacidade — central
            de publicações”, identificando a conta e o canal envolvidos.
            Poderemos solicitar apenas as informações necessárias para verificar
            sua identidade ou autoridade sobre a conta. As solicitações serão
            tratadas conforme os prazos legais e as exigências da plataforma
            correspondente, inclusive as aplicáveis aos dados de API do YouTube.
          </p>
          <p>
            A solicitação pode abranger dados da conta conectada, tokens e
            conteúdo ou registros associados. A equipe avaliará as obrigações de
            conservação e explicará eventuais limitações. Backups podem
            permanecer até a substituição conforme seu ciclo operacional,
            sujeitos às mesmas medidas de proteção.
          </p>
          <p>
            Excluir um cadastro na central, revogar acesso ou solicitar a
            eliminação local não apaga automaticamente posts hospedados pelas
            redes. Para remover esse conteúdo, utilize os controles da
            plataforma de destino ou solicite orientação pelo contato acima.
          </p>
        </>
      ),
    },
    {
      id: "direitos",
      title: "11. Seus direitos",
      content: (
        <>
          <p>
            Nos termos da legislação aplicável, você pode solicitar confirmação
            do tratamento, acesso, correção, informação sobre compartilhamentos,
            anonimização, bloqueio ou eliminação de dados desnecessários ou
            tratados irregularmente, portabilidade quando aplicável e revisão de
            questões relacionadas ao consentimento e ao exercício de seus
            direitos.
          </p>
          <p>
            Encaminhe sua solicitação a <LegalContact />. A resposta considerará
            a identidade do solicitante, os dados efetivamente tratados e
            eventuais obrigações de conservação. Se houver dúvida sobre o
            tratamento realizado por uma rede social, seus próprios canais de
            privacidade também poderão ser utilizados.
          </p>
        </>
      ),
    },
    {
      id: "alteracoes",
      title: "12. Atualizações desta política",
      content: (
        <>
          <p>
            Esta política poderá ser atualizada quando mudarem as
            funcionalidades, os dados tratados ou as exigências aplicáveis. A
            versão vigente e sua data ficam disponíveis nesta página. Mudanças
            relevantes de finalidade ou de permissões devem ser informadas aos
            operadores afetados e, quando necessário, acompanhadas de nova
            autorização.
          </p>
        </>
      ),
    },
  ],
};
