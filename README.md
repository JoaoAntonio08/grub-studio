# GRUB Studio

Editor visual de temas do GRUB2 (gfxmenu): camadas estilo Photoshop para o fundo, componentes do GRUB
arrastáveis, `theme.txt` ao vivo, simulador do boot e gravação do teste em vídeo.

## Abrir

### Pelo GrubStudio.exe

Dê dois cliques em `GrubStudio.exe`. Ele abre numa janela própria, sem console e sem precisar instalar o Node.
Ao fechar a janela, o app encerra. Se você abrir o .exe de novo com ele já aberto, ele só traz a janela de volta.

- Os temas salvos vão para `Documentos\GRUB Studio\`.
- O cache da galeria, a janela e o log (`grubstudio.log`) ficam em `%LOCALAPPDATA%\GrubStudio\`.
- O .exe não é assinado, então o Windows pode mostrar o aviso do SmartScreen na primeira vez ("Mais informações" e depois "Executar assim mesmo").

Para gerar o .exe a partir do código (precisa do Node 22 ou mais novo):
```powershell
npm install
npm run exe
```
O arquivo sai em `dist\GrubStudio.exe`.

### Pelo código

```powershell
node servidor.cjs
```
Depois abra http://127.0.0.1:4870. Nesse modo, os temas vão para `exportado/` e o cache para `galeria-cache/`.
Também dá para abrir `studio/index.html` direto, mas aí os botões "Salvar tema" e "Testar no GRUB" somem e só fica o .zip.

## Do tema ao GRUB de verdade

1. Monte o tema e clique em **Salvar tema**. A pasta vai para `Documentos\GRUB Studio\grub-tema-<nome>`.
2. Clique em **Testar no GRUB** para ver o GRUB real numa máquina virtual (QEMU pelo WSL). Na primeira vez, se faltar algo, o app oferece "Instalar agora".
3. Para usar no Zorin, copie a pasta para lá e rode `sudo ./install.sh` dentro dela. Para desfazer: `sudo ./install.sh --remover`.

## O que tem

- **Fundo → background.png**: cor, degradê, brilho radial, imagem, texto, forma, desfoque, granulado e vinheta, cada um com opacidade e modo de mistura. Tudo é achatado em um PNG de 1920×1080.
- **Componentes do GRUB**: `boot_menu` (painel e destaque da seleção gerados como pixmaps de 9 fatias), `label` (texto fixo, contagem `%d`, `@KEYMAP_SHORT@`), `progress_bar` da contagem e `image`.
- **Ícones** por classe de entrada (`zorin`, `windows`, `efi`, `os`…), gerados ou enviados por você.
- **Galeria de temas**: Minegrub (mundos e menu), Tela/Vimix/Stylish/WhiteSur, Elegant, Catppuccin, Fallout, Poly dark e Distro themes, com as variantes de cada um.
  O servidor baixa os arquivos do GitHub do autor na hora (guarda em `galeria-cache/`) e monta o tema do mesmo jeito que o install.sh original.
  - **Abrir**: o tema inteiro vira o projeto, para personalizar.
  - **Pegar peças**: o menu, os textos, as imagens, as fontes e os ícones dele entram no seu projeto atual. O fundo dele entra como camada oculta.
  - As licenças vão junto na exportação (`LICENSE-*`) e o LEIA-ME lista os créditos. Partes GPL-3.0 tornam o tema derivado GPL.
- **Fontes .pf2 reais**: a prévia desenha as fontes bitmap que vêm nos temas (Minecraft, Fixedsys, Unifont, Terminus…) exatamente como o GRUB.
- **Importar pasta de tema**: abre qualquer tema que esteja no PC.
- **Teste em vídeo**: "Testar ao vivo" (↑ ↓ Enter de verdade, que viram o roteiro), "Tocar roteiro" e "Gravar vídeo" (.mp4/.webm).
- **Exportar**: `tema/` + `install.sh` + `testar.sh` (grub2-theme-preview) + `preview.cfg` + `LEIA-ME.txt`.

## Limites honestos

- O GRUB **não toca animações**. O que se mexe no boot de verdade é a contagem, a barra e a troca de seleção, e o simulador mostra só isso.
- A prévia usa as fontes do Windows (Verdana no lugar de DejaVu), então o tamanho do texto pode mudar alguns pixels.
  O `install.sh` converte as fontes de verdade com `grub-mkfont`.
- Os componentes `circular_progress`, `vbox` e `hbox` ainda não são editáveis. Na importação, o conteúdo dos vbox/hbox é aproveitado e os outros componentes ficam de fora.

## Licença

O código do GRUB Studio é MIT (veja `LICENSE`). Os temas da galeria não fazem parte deste repositório.
Eles são baixados do repositório de cada autor e seguem a licença de lá: MIT para Minegrub, Catppuccin, Fallout e Poly dark, e GPL-3.0 para grub2-themes, Elegant e distro-grub-themes.

## Testar no WSL à mão (grub2-theme-preview)

O botão "Testar no GRUB" faz isto sozinho. Para rodar à mão, no Ubuntu do WSL, uma vez:
```bash
sudo apt install -y pipx grub-common grub-pc-bin grub-efi-amd64-bin qemu-system-x86 ovmf mtools xorriso fontconfig fonts-dejavu-core
pipx install grub2-theme-preview
```
Depois, na pasta exportada:
```bash
cd "/mnt/c/Users/joaob/OneDrive/Documentos/JARVIS/GrubStudio/exportado/grub-tema-horizonte"
bash testar.sh
```
