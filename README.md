# GRUB Studio

Editor visual de temas do GRUB2 (gfxmenu): camadas estilo Photoshop para o fundo, componentes do GRUB
arrastáveis, `theme.txt` ao vivo, simulador do boot e gravação do teste em vídeo.

## Abrir

```powershell
node GrubStudio\servidor.mjs
```
Depois abra http://127.0.0.1:4870. Também dá para abrir `studio/index.html` direto, mas aí o botão "Salvar em exportado/" some e só fica o .zip.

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

## Testar no WSL (grub2-theme-preview)

No Ubuntu do WSL, uma vez:
```bash
sudo apt install -y pipx grub-common grub-pc-bin grub-efi-amd64-bin qemu-system-x86 ovmf mtools xorriso fontconfig fonts-dejavu-core
pipx install grub2-theme-preview
```
Depois, na pasta exportada:
```bash
cd "/mnt/c/Users/joaob/OneDrive/Documentos/JARVIS/GrubStudio/exportado/grub-tema-horizonte"
bash testar.sh
```
