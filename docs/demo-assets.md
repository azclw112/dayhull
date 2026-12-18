# Inside the demo

The board follows a fictional pilot. Four of thirteen teams finished their first import. Six stopped at company ID, two had missing headers and one hit the file limit. Switch the goal to see a different decision take priority. The agent turns are scripted and all mail addresses use the reserved example.org domain.

## Pilot report

[First report](../src/examples/files/first-import.pdf) · [Returned revision](../src/examples/files/import-revised.pdf)

Both are original three-page demonstration documents made with ReportLab. The second version changes the headline, accounts for all thirteen pilot teams and defines a seven-day measurement window. In the [review example](https://azclw112.github.io/dayhull/#/card/6), leave a page comment and send a change request to trigger the prepared revision.

## Catalog photos

These three fictional sample images were created with the built-in OpenAI image generator in text-to-image mode. No source photographs or private files were used. The bundled JPEGs have no location or camera metadata. The generation prompts follow.

### [The carafe](../src/examples/files/carafe.jpg)

> A single editorial product photograph in landscape 3:2, full bleed, for an independent ceramics studio's spring lookbook. A beautifully sculptural low, rounded matte tangerine-red stoneware carafe with an arched handle, next to two small ivory speckled ceramic cups on a rough pale travertine slab. A cool, deep blue textured limewash wall fills the background. Strong late-afternoon light comes diagonally from the upper left casting long sharply defined shadows. The pitcher sits on the right, the cups in the middle, negative blue space on the left. Restrained luxurious art direction for a design magazine, tactile real grain, imperfection, subtle film color. No people, no logos, no text, no typography, no borders, no collage.

### [At the table](../src/examples/files/breakfast.jpg)

> A single photoreal editorial still life, landscape 3:2, full bleed. Overhead looking straight down at an assortment of handmade tableware laid out for a shared brunch, for an independent ceramics studio's spring lookbook. Warm lilac linen tablecloth with a crisp natural fold, several overlapping hand-painted ivory plates with bold cobalt-blue scalloped edges, two vivid mustard yellow bowls, a half cut blood orange and deep red cherries, a pitcher and shadow cropping in from the edge. Slightly asymmetrical, intimate graphic tabletop frame fills the space, tactile ceramics with fine specks of iron, natural Mediterranean sun, saturated joyful color blocking, camera film texture, subtle imperfections and real shadows. Art directed for a design magazine. No people, no hands, no logos, no text, no typography, no borders, no collage.

### [Inside the workshop](../src/examples/files/workshop.jpg)

> Landscape 3:2 full-bleed analog photograph for a ceramics studio's spring lookbook. A working potter's quiet sunlit studio on a cliff beside the sea. Close crop on a row of varied ivory, sage and sand-toned handmade ceramic cups and bowls drying on dusty well-used pine shelves beside a roughly plastered window. Through the window, out of focus, an exquisite luminous strip of turquoise ocean and a headland far away. Warm natural light, strong shadows alternate light and dark on the cups. Composition is grounded, poetic, slightly off-centre, natural imperfections, gorgeous tactile clay texture. Quiet candid editorial lifestyle photography for a design magazine, 50mm lens, subtle fine film grain. No people, no hands, no logos, no text, no typography, no borders, no collage.

## Packaging

The [manifest](../src/examples/files.json) lists the exact filenames, byte counts, types, identifiers and SHA-256 digests. The [build](../src/build.ts) checks these bytes before embedding them in the standalone demo. [Demo cards](../src/examples/showcase.ts), [briefs](../src/examples/library.ts) and [usage examples](../src/examples/analytics.ts) are generated from source. Screenshots in the README use the same sample board. The preview build takes no board database, agent credentials or provider settings as input.

## Second-round photos

**More like this** pairs the chosen photograph with two alternative views of the same subject. **Another round, all different** favors photos that didn’t appear in the previous round. Larger sets can reuse an image with different cover copy. The demo chooses from prepared examples. It never calls an image service.

The following six images used the built-in OpenAI image generator in reference-image mode. Each used only the fictional example linked below it. The prompts are reproduced here.

### [Terrace](../src/examples/files/terrace.jpg)

Based on [carafe.jpg](../src/examples/files/carafe.jpg)

> Produce a new photograph for the same fictional ceramics collection as the reference. Single full-bleed landscape 3:2 photograph, 1536 by 1024, with completely different framing. Preserve the pottery’s distinctive shape, glaze and material. Natural imperfections, exacting independent magazine art direction, tactile photorealism. No text, graphics, brands, signatures, watermarks or people. Take the same orange carafe with the loop handle and two small cream cups outside, on a whitewashed ledge by a calm cobalt sea. The carafe sits on the left in profile with one cup, the other far right. A thin pale horizon runs behind them, far cliffs softly out of focus. A little lemon peel, long crisp summer afternoon shadows and a gentle coastal breeze. The focal point is the way intense orange meets blue.

### [Clay](../src/examples/files/clay.jpg)

Based on [carafe.jpg](../src/examples/files/carafe.jpg)

> Produce a new photograph for the same fictional ceramics collection as the reference. Single full-bleed landscape 3:2 photograph, 1536 by 1024, with completely different framing. Preserve the pottery’s distinctive shape, glaze and material. Natural imperfections, exacting independent magazine art direction, tactile photorealism. No text, graphics, brands, signatures, watermarks or people. An intimate three-quarter view looking down at the orange carafe, almost a macro detail. Crop the lower body boldly at the bottom, feature the elegant arc of the handle and the spout and open mouth. One speckled cup partly enters frame at lower right. Deep aubergine tabletop, low grazing sidelight, quiet chiaroscuro. A bold diagonal composition that reads like an abstract painting from a distance.

### [Linen](../src/examples/files/linen.jpg)

Based on [breakfast.jpg](../src/examples/files/breakfast.jpg)

> Produce a new photograph for the same fictional ceramics collection as the reference. Single full-bleed landscape 3:2 photograph, 1536 by 1024, with completely different framing. Preserve the pottery’s distinctive shape, glaze and material. Natural imperfections, exacting independent magazine art direction, tactile photorealism. No text, graphics, brands, signatures, watermarks or people. Shot at table height across a cream linen tablecloth in the early morning. A stack of four of the same irregular cobalt-edged scalloped plates on the left, a small matching milk jug in the middle and a yellow bowl brimming with fresh cherries to its right. The lip of each plate catches a thin gold edge of sunlight. Soft out-of-focus salmon pink plaster in back, intimate framing and a few scattered cherries in the foreground. Entirely different from an overhead view.

### [Citrus](../src/examples/files/citrus.jpg)

Based on [breakfast.jpg](../src/examples/files/breakfast.jpg)

> Produce a new photograph for the same fictional ceramics collection as the reference. Single full-bleed landscape 3:2 photograph, 1536 by 1024, with completely different framing. Preserve the pottery’s distinctive shape, glaze and material. Natural imperfections, exacting independent magazine art direction, tactile photorealism. No text, graphics, brands, signatures, watermarks or people. An audacious graphic overhead still life with one of these scalloped ivory plates with a hand-painted blue border dominating a pale pool-blue tabletop. Cut blood oranges, a single yellow lemon and curling orange peel spiral over the plate and out into the negative space. Two hard-edged diagonal shadows divide the frame. Let the rich scarlet citrus, fresh blues and the irregular brushwork do all the work. Luminous high noon.

### [Wheel](../src/examples/files/wheel.jpg)

Based on [workshop.jpg](../src/examples/files/workshop.jpg)

> Produce a new photograph for the same fictional ceramics collection as the reference. Single full-bleed landscape 3:2 photograph, 1536 by 1024, with completely different framing. Preserve the pottery’s distinctive shape, glaze and material. Natural imperfections, exacting independent magazine art direction, tactile photorealism. No text, graphics, brands, signatures, watermarks or people. Show another corner of the same pottery studio, with a damp freshly thrown clay bowl on a potter's wheel as the foreground hero. Concentric fine ridges and wet traces of the throwing slip. A worn wooden rib, thin brass loop and sponge nearby. Blurred shelves of simple fired cups in warm green and sand colors fill the background. Warm daylight through a high window, directional and earthy. No human hands. Make the wheel's circle and the bowl's rim echo each other.

### [Glazes](../src/examples/files/glazes.jpg)

Based on [workshop.jpg](../src/examples/files/workshop.jpg)

> Produce a new photograph for the same fictional ceramics collection as the reference. Single full-bleed landscape 3:2 photograph, 1536 by 1024, with completely different framing. Preserve the pottery’s distinctive shape, glaze and material. Natural imperfections, exacting independent magazine art direction, tactile photorealism. No text, graphics, brands, signatures, watermarks or people. A distanced top-down editorial still life on a weathered timber workbench at that sunny workshop. Six small handleless hand-thrown cups displayed as a loose irregular grid, all the same creamy flecked clay outside, each with a different luminous glaze visible inside. A beautiful progression through butter yellow, terracotta, sage, teal, deep blue and cream. A couple of glaze brushes to the side. Clear strong afternoon light and long parallel shadows. Emphasize the individuality of the six irregular rims.
