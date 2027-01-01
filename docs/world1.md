I think the most basic functionality is in place and feels really fun to play.  
I am going to call tier 0 through tier 4 "World 1"

I appreciated finding the right order and process of adding materials to perform large scale reactions.  
Here is the path I took as a user:

# Phase 0 - dust

This stage is for learning the basics of the game.
How to add materials, how to sell materials, what upgrades are available.

# Phase 1 - water and clay

In this tier, the user is introduced the first keystone reaction - clay.
Purchasing brush and workshop upgrades feels encouraged, because magma is a big jump in cost.

# Phase 2 - magma, slag, and obsidian

In this tier, the user is introduced to intermediate materials.  
If they do not experiment with how to correctly make obsidian, tier 3 will feel unachievable.

In this tier, the user needs to use the erase filter function:
1. add magma to take ~ 80% of your cash or workspace 
2. add dust to convert all magma to slag; a layer of dust will sit on top of your slag
3. add water on top of this. the dust turns to clay and separates the water from the slag
    - User needs to use erase, filtered for keystone. This will sell the clay & obsidian while leaving the water and slag to interact

![water atop clay atop slag. using erase - keystone allows the user to sell clay and obsidian](.\world-1-solves\obsidian_generation.png)

# Phase 3 - salt, brine, quartz, ion gas, and ice 

Quartz uses similar solution as obsidian, so there is a familiar way to proceed.  
Ion gas and geodes require more thought.

Here is how I proceeded:
1. Create an X out of ice in the center of the workspace.  
   - The top of the x will function to funnel slag downward
   - the bottom of the x will function to funnel ion gas upward
2. Add dust to the top of the X
3. Add magma to the top of the X to create slag
4. create a floor of ice on the X to create another barrier , now the bottom of the X is separated from the bottom of the workspace
5. add magma and water in the bottom of the workspace to make steam
6. add salt to the bottom of the X. Salt will melt the floor and excess salt will mix with steam to create ion gas. (using pause to stage more salt inside the rising steam is helpful)
7. use erase - basic to break the barried at the very center of the X, allowing the slag to funnel into the ion gas
7. use erase - keystone to sell the geodes

![ice X staging area, slag on top, steam on bottom](.\world-1-solves\geode_generation_1.png)
![creating ion gas](.\world-1-solves\geode_generation_2.png)
![staged for geode creation](.\world-1-solves\geode_generation_3.png)
![harvesting geodes with erase - keystone](.\world-1-solves\geode_generation_4.png)

# Phase 4 - carbon, graphite, catalyst, diamonds

Diamond follows a similar pattern as geode to stage ion gas below catalyst.
The extra complication is creating the catalyst in the top of the X:
1. Add water to the top of the X
2. Add salt to the water, creating brine. 
   - User must be careful not to add too much salt, because excess salt will fall through the brine and melt the ice barrier prematurely
3. create an ice barrier above the brine, creating a new section at the top of the workspace  
4. In the new top workspace, add carbon and magma to make graphite
5. use erase - basic to remove the top layer of ice, dropping the graphite into the brine to make catalyst
6. use erase - basic to remove the center of the X, funnelling catalyst into the ion gas to make diamond.
7. use erase - keystone to sell the diamond, while leaving the catalyst and ion gas to interact

![staging grapite over brine](.\world-1-solves\diamond_generation_1.png)
![catalyst merging into ion gas, creating diamonds](.\world-1-solves\diamond_generation_2.png)

# using hardware - diamond factory

The addition of hardware adds an interesting layer of complexity.  
Both hardware placement and throughput must be carefully considered.  

Drains must be used for both selling keystone materials and ensuring excess materials do not create blockages.  

Here is how I solved diamond generation using spouts, drains, and walls:

1. magma and water spouts create steam, which is funnelled upward through a salt spout
2. salt and water spouts make brine, magma and carbon spouts make graphite.
3. brine flows over graphite, creating catalyst 
4. catalyst flow over the ion gas valve, creating diamonds.
5. diamonds are harvested with drains, excess materials are recollected with drains

There is definitely room for further optimization, but I think the basic idea is in place.  

![diamond factory with hardware](.\world-1-solves\diamond_factory.png)

## post balance - addition of grates, swapping steam and ion mist density

After adding grates and swapping the density of steam and ion mist, world 1 feels much smoother.  

Geode is a much more intuitive solve:  
![geode_generation_grates](.\world-1-solves\geode_generation_grates.png)

Ion mist in diamond factories also feels more intuitive:  

![diamond_factory_grates](.\world-1-solves\diamond_factory_grates.png)
[diamond_factory_grates](.\world-1-solves\diamond_factory_grates.json)