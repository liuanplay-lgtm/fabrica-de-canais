# Fábrica de Canais: onde paramos (03/12/2026)

**Link da ferramenta:** https://liuanplay-lgtm.github.io/fabrica-de-canais/
Use no Chrome ou no Edge, no computador. As chaves ficam salvas só no navegador.

## O que já funciona
- Criar canal (nicho, nomes, descrição, logo, banner, ideias)
- Caçar vídeos virais (precisa da chave da YouTube Data API)
- Moldes por canal
- Produzir: roteiro, narração, imagens, movimento, legendas, música, thumbnail, título, descrição e tags
- Biblioteca com download em .zip

## Custos
- Texto e voz pelo Gemini: tem cota grátis diária
- Imagens pelo Gemini: pagas (é preciso ativar o faturamento no AI Studio). Para testar de graça, desmarque "Gerar imagens com IA"

## Próximos passos combinados
1. Ver se o plano Magnific Plus dá chave de API: magnific.com/developers/dashboard
   - Se der: criar um intermediário grátis na Cloudflare e colocar o Magnific dentro do site (imagens e clipes animados)
   - Se não der: adicionar ao site as opções "Enviar minhas imagens/clipes" e "Colar roteiro pronto"; as imagens e os clipes são feitos pelo Claude no Magnific
2. Opção de animar de verdade só o gancho (primeiros 2–3 s) de cada vídeo
3. Usar o vidIQ (pelo chat do Claude) para escolher o nicho e os temas

Para continuar, abra uma conversa nova com o Claude e diga:
"continuar a Fábrica de Canais: leia o NOTAS.md do repositório liuanplay-lgtm/fabrica-de-canais"
